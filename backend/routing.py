"""Directional, evidence-aware campus routing. No model selects graph edges."""

import hashlib
import itertools
import json
import math
from collections import Counter, OrderedDict
from copy import deepcopy
from functools import lru_cache
from pathlib import Path
from threading import RLock

import networkx as nx
from shapely.ops import substring

from backend.alternatives import diverse_paths
from backend.capabilities import profile_with_capabilities
from backend.graph import GRAPH_FILE, ROOT, _active, steps
from backend.overlay import endpoint_overlay
from backend.profiles import (
    incline_grade,
    report_confidences,
    routing_cost,
    segment_speed,
    soft_hazard_cost,
)
from backend.spatial import TO_WGS, spatial_index

GRADE_FILE = ROOT / "data" / "path_grades.json"
_NETWORKS = OrderedDict()
_CACHE_LOCK = RLock()
_CACHE_LIMIT = 8


def geometry(graph):
    return spatial_index(graph).entries


def clear_routing_caches():
    """Invalidate weighted bases and report associations, never in-flight snapshots."""
    with _CACHE_LOCK:
        _NETWORKS.clear()
        _report_snapshot.cache_clear()


@lru_cache(maxsize=4)
def _load_grades(path, mtime, graph_mtime):
    try:
        payload = json.loads(Path(path).read_text())
        if (
            payload["metadata"]["graph_sha256"]
            != hashlib.sha256(GRAPH_FILE.read_bytes()).hexdigest()
        ):
            return {}, {"status": "graph_mismatch"}
        return payload["edges"], payload["metadata"]
    except (OSError, ValueError, KeyError):
        return {}, {"status": "unavailable"}


def grades():
    if not GRADE_FILE.exists():
        return {}, {"status": "unavailable"}
    return _load_grades(
        str(GRADE_FILE), GRADE_FILE.stat().st_mtime_ns, GRAPH_FILE.stat().st_mtime_ns
    )


def _tag(value):
    return (
        {str(x).lower() for x in value}
        if isinstance(value, list)
        else {str(value).lower()}
    )


def edge_decision(data, grade, hazards, profile, reverse=False):
    """Return penalty, reasons that prohibit this edge, and unknown properties."""
    caps = profile["capabilities"]
    multipliers = profile["multipliers"]
    penalty = 0.0
    reasons = []
    unknown = []
    grade = incline_grade(data) or grade
    if "steps" in _tag(data.get("highway")):
        if caps["stairs"] == "block":
            reasons.append("Mapped stairs conflict with your stair preference")
        elif caps["stairs"] == "avoid":
            penalty += routing_cost(1, multipliers.get("stairs", 0), 1)
    if grade:
        up = grade["max_downhill_pct"] if reverse else grade["max_uphill_pct"]
        down = grade["max_uphill_pct"] if reverse else grade["max_downhill_pct"]
        for direction, value in [("uphill", up), ("downhill", down)]:
            limit = caps[f"max_{direction}_pct"]
            if limit is not None and value > limit:
                reasons.append(
                    f"Estimated {direction} grade {value:.1f}% exceeds your {limit:g}% limit"
                )
    else:
        unknown.append("grade")
    if caps["min_width_m"] is not None:
        try:
            width = float(data.get("width"))
        except (ValueError, TypeError):
            width = None
        if width is None or not math.isfinite(width):
            unknown.append("clear width")
        elif width < caps["min_width_m"]:
            reasons.append("Mapped width is below your required width")
    rough = bool(
        _tag(data.get("surface"))
        & {
            "gravel",
            "ground",
            "dirt",
            "sand",
            "cobblestone",
            "unpaved",
            "grass",
            "sett",
        }
    )
    if rough:
        if caps["rough_surface"] == "block":
            reasons.append("Mapped rough surface conflicts with your preference")
        elif caps["rough_surface"] == "avoid":
            penalty += routing_cost(1, multipliers.get("rough_surface", 0), 1)
    if not data.get("surface"):
        unknown.append("surface")
    if not data.get("accessibility_assessed"):
        unknown.append("overall accessibility")
    for report in hazards:
        if report.get("implicit"):
            continue  # Mapped facts are evaluated above, once.
        kind = report["hazard_type"]
        weight = multipliers.get(kind, 0)
        # Physical closure applies to everybody. Device labels do not.
        if report.get("path_closed"):
            reasons.append("Reported path closure")
            continue
        if weight == "block":
            reasons.append(
                f"Reported {kind.replace('_', ' ')} conflicts with your preferences"
            )
        if (
            caps["min_width_m"] is not None
            and report.get("clear_width_m") is not None
            and report["clear_width_m"] < caps["min_width_m"]
        ):
            reasons.append("Reported clear width is below your required width")
        if kind == "steep_slope" and (
            caps["max_uphill_pct"] is not None or caps["max_downhill_pct"] is not None
        ):
            # A report without a travel direction cannot safely establish signed grade.
            reasons.append(
                "Reported slope has no verified travel direction; avoided with your slope limits"
            )
    penalty += soft_hazard_cost(hazards, multipliers)
    if caps["unknown_policy"] == "exclude" and unknown:
        reasons.append("Unassessed path excluded by your uncertainty preference")
    return penalty, reasons, unknown


def _snap(index, latlon):
    return index.nearest_edge(latlon)


@lru_cache(maxsize=16)
def _report_snapshot(graph, serialized):
    index = spatial_index(graph)
    assigned = {}
    unassigned = []
    for report in json.loads(serialized):
        entry, _position, distance = _snap(
            index, (float(report["lat"]), float(report["lon"]))
        )
        if distance > 15:
            unassigned.append(report["id"])
        else:
            assigned.setdefault(entry[3], []).append(report)
    return assigned, unassigned


def _categories(reasons, force_avoid):
    result = [
        "Estimated " + r.split()[1] + " grade exceeds your limit"
        if r.startswith("Estimated ")
        else r
        for r in reasons
    ]
    if force_avoid:
        result.append("Reported issue excluded for this alternative")
    return result


def _mapped_barriers(entry):
    _, _, _, ident, data, line = entry
    kinds = []
    if "steps" in _tag(data.get("highway")):
        kinds.append(("stairs", "Mapped stairs"))
    if _tag(data.get("surface")) & {
        "gravel",
        "ground",
        "dirt",
        "sand",
        "cobblestone",
        "unpaved",
        "grass",
        "sett",
    }:
        kinds.append(("rough_surface", "Mapped surface: " + str(data.get("surface"))))
    if not kinds:
        return []
    point = line.interpolate(0.5, normalized=True)
    lon, lat = TO_WGS.transform(point.x, point.y)
    return [
        {
            "id": f"osm:{ident}:{kind}",
            "lat": lat,
            "lon": lon,
            "hazard_type": kind,
            "severity": 1,
            "implicit": True,
            "source": "OpenStreetMap",
            "confidence": 1.0,
            "description": label,
        }
        for kind, label in kinds
    ]


def _section(
    entry, grade, attached, profile, avoid_ids, left, right, a, b, points=None
):
    _u, _v, _k, ident, data, line = entry
    if points is None:
        part = substring(line, left, right)
        xy = list(part.coords)
        if len(xy) == 1:
            xy *= 2
        points = [[lat, lon] for lon, lat in (TO_WGS.transform(x, y) for x, y in xy)]
    grade = incline_grade(data) or grade
    length = max(0, right - left)
    result = []
    for reverse, x, y, shape in [
        (False, a, b, points),
        (True, b, a, list(reversed(points))),
    ]:
        penalty, reasons, unknown = edge_decision(
            data, grade, attached, profile, reverse
        )
        if length < 1e-6:
            penalty, reasons, unknown = 0, [], []
        force = length >= 1e-6 and any(str(h.get("id")) in avoid_ids for h in attached)
        attrs = {
            "length": length,
            "cost": length * profile["speed"] / segment_speed(profile, grade, reverse)
            + penalty,
            "seconds": length / segment_speed(profile, grade, reverse),
            "points": shape,
            "data": data,
            "reports": attached if length >= 1e-6 else [],
            "unknown": unknown,
            "edge_id": ident,
            "grade": grade,
            "reverse": reverse,
        }
        result.append((x, y, (ident, left, right), attrs, _categories(reasons, force)))
    return result


def _add_sections(selected, walking, excluded, sections):
    for x, y, key, attrs, reasons in sections:
        walking.add_edge(x, y, key=key, **attrs)
        if reasons:
            excluded.update(reasons)
        else:
            selected.add_edge(x, y, key=key, **attrs)


def _base_networks(graph, profile, serialized_reports, grade_records, avoid_ids):
    # Include every route-affecting value. Expired reports are removed before hashing.
    key = (
        graph,
        json.dumps(profile, sort_keys=True),
        serialized_reports,
        json.dumps(grade_records, sort_keys=True),
        tuple(sorted(avoid_ids)),
    )
    with _CACHE_LOCK:
        cached = _NETWORKS.get(key)
        if cached is not None:
            _NETWORKS.move_to_end(key)
            return cached
        reports_by_edge, unassigned = _report_snapshot(graph, serialized_reports)
        selected = nx.MultiDiGraph()
        walking = nx.MultiDiGraph()
        excluded = Counter()
        details = {}
        for entry in geometry(graph):
            u, v, _k, ident, data, line = entry
            grade = grade_records.get(ident)
            if grade is None and "max_uphill_pct" in data:
                grade = data
            attached = reports_by_edge.get(ident, []) + _mapped_barriers(entry)
            sections = _section(
                entry,
                grade,
                attached,
                profile,
                avoid_ids,
                0,
                line.length,
                u,
                v,
                points=spatial_index(graph).wgs_points[ident],
            )
            details[ident] = (grade, attached, sections)
            _add_sections(selected, walking, excluded, sections)
        cached = (selected, walking, excluded, details, reports_by_edge, unassigned)
        _NETWORKS[key] = cached
        while len(_NETWORKS) > _CACHE_LIMIT:
            _NETWORKS.popitem(last=False)
        return cached


def plan(
    graph,
    start,
    end,
    profile,
    reports=None,
    grade_data=None,
    avoid_report_ids=None,
    max_alternatives=1,
):
    profile = profile_with_capabilities(profile, profile.get("capabilities"))
    index = spatial_index(graph)
    entries = index.entries
    if not entries:
        raise ValueError("Walking map is empty")
    source, sd, sgap = _snap(index, start)
    target, td, tgap = _snap(index, end)
    if max(sgap, tgap) > 80:
        raise ValueError(
            "Starting location or destination is outside the supported UMD College Park walking map, or more than 80 m from a mapped path. Choose a point on a mapped campus path."
        )
    reports = [h for h in (reports or []) if _active(h) and h.get("source") != "seed"]
    avoid_report_ids = {str(ident) for ident in (avoid_report_ids or [])}
    grade_records, provenance = (
        grades() if grade_data is None else (grade_data, {"status": "test_fixture"})
    )
    reports = report_confidences(reports)
    serialized_reports = json.dumps(reports, sort_keys=True)
    base, base_walking, base_excluded, details, reports_by_edge, unassigned = (
        _base_networks(
            graph, profile, serialized_reports, grade_records, avoid_report_ids
        )
    )
    # Read-only adjacency overlays isolate the two virtual endpoint edge splits.
    # Cached graph topology and parallel edges remain immutable.
    H = nx.MultiDiGraph()
    walking = nx.MultiDiGraph()
    excluded = base_excluded.copy()
    cuts = {}
    endpoint_entries = {source[3]: source, target[3]: target}
    cuts.setdefault(source[3], []).append((sd, "origin"))
    cuts.setdefault(target[3], []).append((td, "destination"))
    for ident, positions in cuts.items():
        entry = endpoint_entries[ident]
        u, v, _k, _, _data, line = entry
        grade, attached, old_sections = details[ident]
        for x, y, key, attrs, reasons in old_sections:
            excluded.subtract(reasons)
        positions = sorted([(0, u), *positions, (line.length, v)], key=lambda p: p[0])
        for (left, a), (right, b) in itertools.pairwise(positions):
            _add_sections(
                H,
                walking,
                excluded,
                _section(
                    entry, grade, attached, profile, avoid_report_ids, left, right, a, b
                ),
            )
    H = endpoint_overlay(base, H, set(cuts))
    walking = endpoint_overlay(base_walking, walking, set(cuts))
    excluded = +excluded

    def extract(network, weight, nodes=None):
        try:
            if nodes is None:
                nodes = nx.shortest_path(
                    network, "origin", "destination", weight=weight
                )
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            return {
                "points": [],
                "length_m": 0,
                "minutes": 0,
                "hazards": [],
                "blocked": True,
                "steps": [],
                "message": "No route meets your constraints with the available map evidence.",
                "unknown_segments": 0,
                "terrain_profile": [],
            }
        points = []
        length = 0
        seconds = 0
        total_cost = 0
        hazards = {}
        unknown_ids = set()
        edge_info = {}
        coords = {}
        terrain = []
        for a, b in itertools.pairwise(nodes):
            e = min(network[a][b].values(), key=lambda attrs: attrs[weight])
            ps = e["points"]
            length += e["length"]
            seconds += e["seconds"]
            total_cost += e["cost"]
            points.extend([point[:] for point in (ps[1:] if points else ps)])
            for h in e["reports"]:
                hazards[h["id"]] = h
            if e["unknown"]:
                unknown_ids.add(e["edge_id"])
            edge_info[(a, b)] = {
                "name": e["data"].get("name"),
                "length": e["length"],
                "points": ps,
            }
            coords[a] = ps[0]
            coords[b] = ps[-1]
            g = e["grade"]
            rev = e["reverse"]
            terrain.append(
                {
                    "length_m": round(e["length"], 1),
                    "max_uphill_pct": g["max_downhill_pct" if rev else "max_uphill_pct"]
                    if g
                    else None,
                    "max_downhill_pct": g[
                        "max_uphill_pct" if rev else "max_downhill_pct"
                    ]
                    if g
                    else None,
                    "status": g.get("status", "terrain_estimate") if g else "unknown",
                }
            )
        directions = steps(
            {
                "_nodes": nodes,
                "points": points,
                "_edge_info": edge_info,
                "_coords": coords,
                "_route_hazards": [],
            }
        )
        return {
            "points": points,
            "length_m": round(length, 1),
            "minutes": round(seconds / 60, 1),
            "hazards": deepcopy(list(hazards.values())),
            "blocked": False,
            "steps": directions,
            "unknown_segments": len(unknown_ids),
            "terrain_profile": terrain,
            "assessment": "partially_assessed" if unknown_ids else "mapped_evidence",
            "cost": round(total_cost, 3),
        }

    selected = extract(H, "cost")
    baseline = extract(walking, "length")
    fallback = (
        {
            **deepcopy(baseline),
            "blocked": True,
            "steps": [],
            "message": "Reference only: this path violates one or more selected constraints.",
        }
        if selected["blocked"] and baseline["points"]
        else None
    )
    alternatives = []
    for nodes in diverse_paths(H, max_alternatives):
        option = extract(H, "cost", nodes)
        option_ids = {h["id"] for h in option["hazards"]}
        bypassed = [h for h in baseline["hazards"] if h["id"] not in option_ids]
        kinds = sorted({h["hazard_type"].replace("_", " ") for h in bypassed})
        extra = round(max(0, option["minutes"] - baseline["minutes"]), 1)
        option["reason"] = (
            ("Avoids " + ", ".join(kinds))
            if kinds
            else "Matches your known route constraints"
        ) + f"; +{extra:g} min versus shortest walking route."
        alternatives.append(option)
    endpoint_issues = []
    if selected["blocked"]:
        for label, entry in [("Start", source), ("Destination", target)]:
            grade = grade_records.get(entry[3])
            checks = [
                edge_decision(
                    entry[4], grade, reports_by_edge.get(entry[3], []), profile, reverse
                )[1]
                for reverse in (False, True)
            ]
            if all(checks):
                endpoint_issues.append(
                    f"{label} was matched to a path excluded by your profile: {checks[0][0]}. A nearby alternative entrance or path may work; the connection to it has not been assessed."
                )

    ids = {h["id"] for h in selected["hazards"]}
    avoided = [h for h in baseline["hazards"] if h["id"] not in ids]
    warnings = [
        "Map and reports are incomplete. No route is certified accessible. Terrain grades are estimates; cross-slope and curb heights are unassessed."
    ]
    warnings.extend(endpoint_issues)
    if selected["unknown_segments"]:
        warnings.append(
            f"{selected['unknown_segments']} path segments have unassessed properties."
        )
    if max(sgap, tgap) > 3:
        warnings.append(
            f"Start/end are {sgap:.0f} m / {tgap:.0f} m from the mapped path. These approach connections are unassessed and not included in directions."
        )
    if unassigned:
        warnings.append(
            f"{len(unassigned)} reports could not be associated with a path within 15 m."
        )
    revision = hashlib.sha256(json.dumps(reports, sort_keys=True).encode()).hexdigest()[
        :16
    ]
    summary = (
        "No route meets your selected constraints."
        if selected["blocked"]
        else f"Route matching known constraints: {selected['minutes']} minutes. Review unassessed conditions."
    )
    return {
        "walking": baseline,
        "alternatives": alternatives,
        "alternatives_note": f"Found {len(alternatives)} sufficiently different route(s) in a bounded search; unassessed conditions remain.",
        "fallback_route": fallback,
        "profile_route": selected,
        "hazards_avoided": avoided,
        "extra_minutes": round(max(0, selected["minutes"] - baseline["minutes"]), 1),
        "steps": selected["steps"],
        "summary": summary,
        "hazards": reports,
        "warnings": warnings,
        "endpoint_issues": endpoint_issues,
        "constraints": profile["capabilities"],
        "excluded_reasons": dict(excluded),
        "data_revision": revision,
        "grade_source": provenance,
        "snap_distances_m": {"start": round(sgap, 1), "end": round(tgap, 1)},
    }
