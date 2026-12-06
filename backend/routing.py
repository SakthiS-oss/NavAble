"""Directional, evidence-aware campus routing. No model selects graph edges.

``plan`` builds a weighted network for a profile and a snapshot of reports, splits the
two edges nearest the start and end so routes begin and end on the path itself, and
returns the profile route, the plain walking route for comparison, and up to three
diverse alternatives.
"""

import hashlib
import itertools
import json
import math
from collections import Counter, OrderedDict
from copy import deepcopy
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from threading import RLock

import networkx as nx
from shapely.ops import substring

from backend import config, storage
from backend.alternatives import diverse_paths
from backend.capabilities import profile_with_capabilities
from backend.guidance import EdgeGeometry, RoutePath, steps
from backend.overlay import endpoint_overlay
from backend.profiles import (
    incline_grade,
    report_confidences,
    routing_cost,
    segment_speed,
    soft_hazard_cost,
)
from backend.spatial import TO_WGS, spatial_index

ROUGH_SURFACES = frozenset(
    {"gravel", "ground", "dirt", "sand", "cobblestone", "unpaved", "grass", "sett"}
)
# Below this length a section is a zero-length split point, not a real path.
_MIN_SECTION_M = 1e-6

DISCLAIMER = (
    "Map and reports are incomplete. No route is certified accessible. Terrain grades are "
    "estimates; cross-slope and curb heights are unassessed."
)
NO_ROUTE_MESSAGE = "No route meets your constraints with the available map evidence."

_networks = OrderedDict()
_networks_lock = RLock()


# --- Shared lookups ----------------------------------------------------------------------


def geometry(graph):
    """Return the spatial index entries: (u, v, key, ident, data, line_in_meters)."""
    return spatial_index(graph).entries


def clear_routing_caches():
    """Invalidate weighted networks and report associations (not in-flight requests)."""
    with _networks_lock:
        _networks.clear()
        _report_snapshot.cache_clear()


@lru_cache(maxsize=4)
def _load_grades(path, mtime, graph_mtime):
    # mtime arguments are part of the cache key so edited files are re-read.
    try:
        payload = json.loads(Path(path).read_text())
        graph_hash = hashlib.sha256(config.GRAPH_FILE.read_bytes()).hexdigest()
        if payload["metadata"]["graph_sha256"] != graph_hash:
            return {}, {"status": "graph_mismatch"}
        return payload["edges"], payload["metadata"]
    except (OSError, ValueError, KeyError):
        return {}, {"status": "unavailable"}


def grades():
    """Return (grade records by edge id, provenance metadata)."""
    if not config.GRADE_FILE.exists():
        return {}, {"status": "unavailable"}
    return _load_grades(
        str(config.GRADE_FILE),
        config.GRADE_FILE.stat().st_mtime_ns,
        config.GRAPH_FILE.stat().st_mtime_ns,
    )


def osm_tags(value):
    """Normalize an OSM tag (a string or a list of strings) to a lowercase set."""
    if isinstance(value, list):
        return {str(item).lower() for item in value}
    return {str(value).lower()}


# --- Edge evaluation ---------------------------------------------------------------------


def edge_decision(data, grade, hazards, profile, reverse=False):
    """Evaluate one edge direction for a profile.

    Returns (penalty in equivalent meters, reasons that prohibit the edge, names of
    properties that are not assessed on the map).
    """
    caps = profile["capabilities"]
    multipliers = profile["multipliers"]
    penalty = 0.0
    reasons = []
    unknown = []
    grade = incline_grade(data) or grade

    if "steps" in osm_tags(data.get("highway")):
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

    if osm_tags(data.get("surface")) & ROUGH_SURFACES:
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
            continue  # Mapped facts were evaluated above, once.
        reasons.extend(_report_conflicts(report, caps, multipliers))

    penalty += soft_hazard_cost(hazards, multipliers)
    if caps["unknown_policy"] == "exclude" and unknown:
        reasons.append("Unassessed path excluded by your uncertainty preference")
    return penalty, reasons, unknown


def _report_conflicts(report, caps, multipliers):
    kind = report["hazard_type"]
    # A physical closure applies to everybody, whatever their profile.
    if report.get("path_closed"):
        return ["Reported path closure"]
    reasons = []
    if multipliers.get(kind, 0) == "block":
        reasons.append(f"Reported {kind.replace('_', ' ')} conflicts with your preferences")
    clear_width = report.get("clear_width_m")
    min_width = caps["min_width_m"]
    if min_width is not None and clear_width is not None and clear_width < min_width:
        reasons.append("Reported clear width is below your required width")
    has_slope_limit = caps["max_uphill_pct"] is not None or caps["max_downhill_pct"] is not None
    if kind == "steep_slope" and has_slope_limit:
        # A report without a travel direction cannot establish a signed grade.
        reasons.append(
            "Reported slope has no verified travel direction; avoided with your slope limits"
        )
    return reasons


def _mapped_barriers(entry):
    """Turn barriers tagged in OpenStreetMap into implicit, report-shaped records."""
    _, _, _, ident, data, line = entry
    kinds = []
    if "steps" in osm_tags(data.get("highway")):
        kinds.append(("stairs", "Mapped stairs"))
    if osm_tags(data.get("surface")) & ROUGH_SURFACES:
        kinds.append(("rough_surface", "Mapped surface: " + str(data.get("surface"))))
    if not kinds:
        return []
    midpoint = line.interpolate(0.5, normalized=True)
    lon, lat = TO_WGS.transform(midpoint.x, midpoint.y)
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


def _nearest_path_edge(index, latlon):
    """Return (index entry, offset along it in meters, distance to it in meters)."""
    return index.nearest_edge(latlon)


@lru_cache(maxsize=16)
def _report_snapshot(graph, serialized_reports):
    """Map each report to its nearest edge id; return (by edge, ids too far away)."""
    index = spatial_index(graph)
    by_edge = {}
    unassigned = []
    for report in json.loads(serialized_reports):
        latlon = (float(report["lat"]), float(report["lon"]))
        entry, _offset, distance = _nearest_path_edge(index, latlon)
        if distance > config.REPORT_MATCH_RADIUS_M:
            unassigned.append(report["id"])
        else:
            by_edge.setdefault(entry[3], []).append(report)
    return by_edge, unassigned


def _readable_reasons(reasons, force_avoid):
    """Group numeric grade reasons so the excluded-reason counts stay meaningful."""
    result = []
    for reason in reasons:
        if reason.startswith("Estimated "):
            reason = "Estimated " + reason.split()[1] + " grade exceeds your limit"
        result.append(reason)
    if force_avoid:
        result.append("Reported issue excluded for this alternative")
    return result


# --- Network construction ----------------------------------------------------------------


def _section(entry, grade, attached, profile, avoid_ids, left, right, a, b, points=None):
    """Return both travel directions of the part of an edge between ``left`` and ``right``.

    Each item is (from_node, to_node, key, attributes, reasons_it_is_prohibited).
    """
    _u, _v, _k, ident, data, line = entry
    if points is None:
        coords = list(substring(line, left, right).coords)
        if len(coords) == 1:
            coords *= 2
        points = [[lat, lon] for lon, lat in (TO_WGS.transform(x, y) for x, y in coords)]
    grade = incline_grade(data) or grade
    length = max(0, right - left)
    is_point = length < _MIN_SECTION_M

    result = []
    for reverse, x, y, shape in [(False, a, b, points), (True, b, a, list(reversed(points)))]:
        if is_point:
            penalty, reasons, unknown = 0, [], []
        else:
            penalty, reasons, unknown = edge_decision(data, grade, attached, profile, reverse)
        force_avoid = not is_point and any(str(h.get("id")) in avoid_ids for h in attached)
        speed = segment_speed(profile, grade, reverse)
        attrs = {
            "length": length,
            "cost": length * profile["speed"] / speed + penalty,
            "seconds": length / speed,
            "points": shape,
            "data": data,
            "reports": [] if is_point else attached,
            "unknown": unknown,
            "edge_id": ident,
            "grade": grade,
            "reverse": reverse,
        }
        result.append((x, y, (ident, left, right), attrs, _readable_reasons(reasons, force_avoid)))
    return result


def _add_sections(permitted, walking, excluded, sections):
    """Add sections to the walking network, and to the permitted one if allowed."""
    for x, y, key, attrs, reasons in sections:
        walking.add_edge(x, y, key=key, **attrs)
        if reasons:
            excluded.update(reasons)
        else:
            permitted.add_edge(x, y, key=key, **attrs)


@dataclass(frozen=True)
class _BaseNetworks:
    permitted: nx.MultiDiGraph
    walking: nx.MultiDiGraph
    excluded: Counter
    details: dict  # edge id -> (grade, attached reports, sections)
    reports_by_edge: dict
    unassigned: list


def _base_networks(graph, profile, serialized_reports, grade_records, avoid_ids):
    # The key includes every value that affects costs. Expired reports were removed
    # before serialization, so expiry also invalidates the cache.
    key = (
        graph,
        json.dumps(profile, sort_keys=True),
        serialized_reports,
        json.dumps(grade_records, sort_keys=True),
        tuple(sorted(avoid_ids)),
    )
    with _networks_lock:
        cached = _networks.get(key)
        if cached is not None:
            _networks.move_to_end(key)
            return cached

        reports_by_edge, unassigned = _report_snapshot(graph, serialized_reports)
        permitted = nx.MultiDiGraph()
        walking = nx.MultiDiGraph()
        excluded = Counter()
        details = {}
        wgs_points = spatial_index(graph).wgs_points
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
                points=wgs_points[ident],
            )
            details[ident] = (grade, attached, sections)
            _add_sections(permitted, walking, excluded, sections)

        cached = _BaseNetworks(permitted, walking, excluded, details, reports_by_edge, unassigned)
        _networks[key] = cached
        while len(_networks) > config.ROUTE_NETWORK_CACHE_SIZE:
            _networks.popitem(last=False)
        return cached


def _with_endpoints(base, profile, avoid_ids, source, source_offset, target, target_offset):
    """Overlay request-local "origin"/"destination" nodes splitting the endpoint edges.

    The cached base networks are never modified.
    """
    permitted = nx.MultiDiGraph()
    walking = nx.MultiDiGraph()
    excluded = base.excluded.copy()
    endpoint_entries = {source[3]: source, target[3]: target}
    cuts = {source[3]: [(source_offset, "origin")]}
    cuts.setdefault(target[3], []).append((target_offset, "destination"))

    for ident, positions in cuts.items():
        entry = endpoint_entries[ident]
        u, v, _k, _ident, _data, line = entry
        grade, attached, old_sections = base.details[ident]
        for *_ignored, reasons in old_sections:
            excluded.subtract(reasons)
        positions = sorted([(0, u), *positions, (line.length, v)], key=lambda p: p[0])
        for (left, a), (right, b) in itertools.pairwise(positions):
            sections = _section(entry, grade, attached, profile, avoid_ids, left, right, a, b)
            _add_sections(permitted, walking, excluded, sections)

    cut_nodes = {node for entry in endpoint_entries.values() for node in entry[:2]}
    permitted = endpoint_overlay(base.permitted, permitted, set(cuts), cut_nodes)
    walking = endpoint_overlay(base.walking, walking, set(cuts), cut_nodes)
    return permitted, walking, +excluded


# --- Route extraction --------------------------------------------------------------------


def _blocked_route():
    return {
        "points": [],
        "length_m": 0,
        "minutes": 0,
        "hazards": [],
        "blocked": True,
        "steps": [],
        "message": NO_ROUTE_MESSAGE,
        "unknown_segments": 0,
        "terrain_profile": [],
    }


def _terrain_entry(edge):
    grade = edge["grade"]
    if not grade:
        return {
            "length_m": round(edge["length"], 1),
            "max_uphill_pct": None,
            "max_downhill_pct": None,
            "status": "unknown",
        }
    up_key, down_key = ("max_downhill_pct", "max_uphill_pct")
    if not edge["reverse"]:
        up_key, down_key = down_key, up_key
    return {
        "length_m": round(edge["length"], 1),
        "max_uphill_pct": grade[up_key],
        "max_downhill_pct": grade[down_key],
        "status": grade.get("status", "terrain_estimate"),
    }


def extract_route(network, weight, nodes=None):
    """Turn a node path through ``network`` into the public route dictionary.

    When ``nodes`` is None the cheapest origin-to-destination path by ``weight`` is used.
    """
    if nodes is None:
        try:
            nodes = nx.shortest_path(network, "origin", "destination", weight=weight)
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            return _blocked_route()

    points = []
    length = 0.0
    seconds = 0.0
    total_cost = 0.0
    hazards = {}
    unknown_edges = set()
    edges = {}
    coords = {}
    terrain = []
    for a, b in itertools.pairwise(nodes):
        edge = min(network[a][b].values(), key=lambda attrs: attrs[weight])
        shape = edge["points"]
        length += edge["length"]
        seconds += edge["seconds"]
        total_cost += edge["cost"]
        points.extend(point[:] for point in (shape[1:] if points else shape))
        for report in edge["reports"]:
            hazards[report["id"]] = report
        if edge["unknown"]:
            unknown_edges.add(edge["edge_id"])
        edges[(a, b)] = EdgeGeometry(
            length=edge["length"], points=shape, name=edge["data"].get("name")
        )
        coords[a] = shape[0]
        coords[b] = shape[-1]
        terrain.append(_terrain_entry(edge))

    path = RoutePath(nodes=nodes, points=points, edges=edges, coords=coords)
    return {
        "points": points,
        "length_m": round(length, 1),
        "minutes": round(seconds / 60, 1),
        "hazards": deepcopy(list(hazards.values())),
        "blocked": False,
        "steps": steps(path),
        "unknown_segments": len(unknown_edges),
        "terrain_profile": terrain,
        "assessment": "partially_assessed" if unknown_edges else "mapped_evidence",
        "cost": round(total_cost, 3),
    }


def _alternatives(network, baseline, max_alternatives):
    options = []
    for nodes in diverse_paths(network, max_alternatives):
        option = extract_route(network, "cost", nodes)
        option_ids = {h["id"] for h in option["hazards"]}
        bypassed = [h for h in baseline["hazards"] if h["id"] not in option_ids]
        kinds = sorted({h["hazard_type"].replace("_", " ") for h in bypassed})
        extra = round(max(0, option["minutes"] - baseline["minutes"]), 1)
        reason = ("Avoids " + ", ".join(kinds)) if kinds else "Matches your known route constraints"
        option["reason"] = f"{reason}; +{extra:g} min versus shortest walking route."
        options.append(option)
    return options


def _endpoint_issues(base, grade_records, profile, source, target):
    """Explain when the start or end edge itself is excluded in both directions."""
    issues = []
    for label, entry in [("Start", source), ("Destination", target)]:
        grade = grade_records.get(entry[3])
        reports = base.reports_by_edge.get(entry[3], [])
        checks = [
            edge_decision(entry[4], grade, reports, profile, reverse)[1]
            for reverse in (False, True)
        ]
        if all(checks):
            issues.append(
                f"{label} was matched to a path excluded by your profile: {checks[0][0]}. "
                "A nearby alternative entrance or path may work; the connection to it has "
                "not been assessed."
            )
    return issues


def _warnings(selected, endpoint_issues, start_gap, end_gap, unassigned):
    warnings = [DISCLAIMER, *endpoint_issues]
    if selected["unknown_segments"]:
        warnings.append(f"{selected['unknown_segments']} path segments have unassessed properties.")
    if max(start_gap, end_gap) > config.ENDPOINT_GAP_WARNING_M:
        warnings.append(
            f"Start/end are {start_gap:.0f} m / {end_gap:.0f} m from the mapped path. These "
            "approach connections are unassessed and not included in directions."
        )
    if unassigned:
        warnings.append(
            f"{len(unassigned)} reports could not be associated with a path within "
            f"{config.REPORT_MATCH_RADIUS_M} m."
        )
    return warnings


# --- Public entry points -----------------------------------------------------------------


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
    """Plan the profile route, walking baseline and alternatives between two (lat, lon)."""
    profile = profile_with_capabilities(profile, profile.get("capabilities"))
    index = spatial_index(graph)
    if not index.entries:
        raise ValueError("Walking map is empty")
    source, source_offset, start_gap = _nearest_path_edge(index, start)
    target, target_offset, end_gap = _nearest_path_edge(index, end)
    if max(start_gap, end_gap) > config.MAX_ENDPOINT_SNAP_M:
        raise ValueError(
            "Starting location or destination is outside the supported UMD College Park "
            f"walking map, or more than {config.MAX_ENDPOINT_SNAP_M} m from a mapped path. "
            "Choose a point on a mapped campus path."
        )

    reports = [h for h in (reports or []) if storage.is_active(h) and h.get("source") != "seed"]
    reports = report_confidences(reports)
    avoid_ids = {str(ident) for ident in (avoid_report_ids or [])}
    if grade_data is None:
        grade_records, provenance = grades()
    else:
        grade_records, provenance = grade_data, {"status": "test_fixture"}

    serialized_reports = json.dumps(reports, sort_keys=True)
    base = _base_networks(graph, profile, serialized_reports, grade_records, avoid_ids)
    permitted, walking, excluded = _with_endpoints(
        base, profile, avoid_ids, source, source_offset, target, target_offset
    )

    selected = extract_route(permitted, "cost")
    baseline = extract_route(walking, "length")
    fallback = None
    if selected["blocked"] and baseline["points"]:
        fallback = {
            **deepcopy(baseline),
            "blocked": True,
            "steps": [],
            "message": "Reference only: this path violates one or more selected constraints.",
        }
    alternatives = _alternatives(permitted, baseline, max_alternatives)
    endpoint_issues = (
        _endpoint_issues(base, grade_records, profile, source, target)
        if selected["blocked"]
        else []
    )

    selected_ids = {h["id"] for h in selected["hazards"]}
    if selected["blocked"]:
        summary = "No route meets your selected constraints."
    else:
        summary = (
            f"Route matching known constraints: {selected['minutes']} minutes. "
            "Review unassessed conditions."
        )
    return {
        "walking": baseline,
        "alternatives": alternatives,
        "alternatives_note": (
            f"Found {len(alternatives)} sufficiently different route(s) in a bounded search; "
            "unassessed conditions remain."
        ),
        "fallback_route": fallback,
        "profile_route": selected,
        "hazards_avoided": [h for h in baseline["hazards"] if h["id"] not in selected_ids],
        "extra_minutes": round(max(0, selected["minutes"] - baseline["minutes"]), 1),
        "steps": selected["steps"],
        "summary": summary,
        "hazards": reports,
        "warnings": _warnings(selected, endpoint_issues, start_gap, end_gap, base.unassigned),
        "endpoint_issues": endpoint_issues,
        "constraints": profile["capabilities"],
        "excluded_reasons": dict(excluded),
        "data_revision": hashlib.sha256(serialized_reports.encode()).hexdigest()[:16],
        "grade_source": provenance,
        "snap_distances_m": {"start": round(start_gap, 1), "end": round(end_gap, 1)},
    }


def compare(graph, start, end, profile, max_alternatives=3):
    """Plan with the currently stored, unexpired hazard reports."""
    return plan(
        graph,
        start,
        end,
        profile,
        storage.read_active_hazards(),
        max_alternatives=max_alternatives,
    )
