"""Campus walking graph, hazard snapping, route comparison and spoken steps."""

from __future__ import annotations

import itertools
import json
from collections import OrderedDict
from datetime import UTC, datetime
from math import atan2, cos, degrees, radians, sin, sqrt
from pathlib import Path
from threading import RLock

import networkx as nx
import osmnx as ox

from backend.profiles import (
    HAZARD_MULTIPLIER,
    report_confidences,
    soft_hazard_cost,
)

ROOT = Path(__file__).resolve().parents[1]
GRAPH_FILE = ROOT / "data" / "umd_walk.graphml"
HAZARD_COST_METERS = HAZARD_MULTIPLIER
BLOCK_COST = 1e9
_GRAPH = None
_SNAPPED = []
_HAZARDS_BY_EDGE = {}
_SNAP_SOURCE = None
_ROUTE_GRAPH_CACHE = OrderedDict()
_ROUTE_GRAPH_CACHE_LOCK = RLock()
_ROUTE_GRAPH_CACHE_LIMIT = 8
_PROFILE_TREE_CACHE = OrderedDict()
_PROFILE_TREE_CACHE_LIMIT = 128


def haversine(lat1, lon1, lat2, lon2):
    r = 6371000
    p1, p2 = radians(lat1), radians(lat2)
    dp = radians(lat2 - lat1)
    dl = radians(lon2 - lon1)
    a = sin(dp / 2) ** 2 + cos(p1) * cos(p2) * sin(dl / 2) ** 2
    return 2 * r * atan2(sqrt(a), sqrt(1 - a))


def load_graph():
    global _GRAPH
    if _GRAPH is not None:
        return _GRAPH
    if GRAPH_FILE.exists():
        _GRAPH = ox.load_graphml(GRAPH_FILE).to_undirected()
    else:
        GRAPH_FILE.parent.mkdir(parents=True, exist_ok=True)
        _GRAPH = ox.graph_from_point(
            (38.9869, -76.9426), dist=1500, network_type="walk", simplify=True
        )
        _GRAPH = _GRAPH.to_undirected()
        ox.save_graphml(_GRAPH, GRAPH_FILE)
    from backend.spatial import spatial_index

    spatial_index(_GRAPH)
    return _GRAPH


def nearest_node(G, lat, lon):
    from backend.spatial import spatial_index

    return spatial_index(G).nearest_node(lat, lon)


def _xy(lat, lon, lat0):
    return (radians(lon) * 6371000 * cos(radians(lat0)), radians(lat) * 6371000)


def _seg_distance(lat, lon, a, b):
    lat0 = lat
    px, py = _xy(lat, lon, lat0)
    ax, ay = _xy(a[1], a[0], lat0)
    bx, by = _xy(b[1], b[0], lat0)
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)))
    return sqrt((px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2)


def _edge_points(G, u, v, data):
    geom = data.get("geometry")
    if geom is not None:
        pts = [(float(y), float(x)) for x, y in geom.coords]
        u_pt = (float(G.nodes[u]["y"]), float(G.nodes[u]["x"]))
        (float(G.nodes[v]["y"]), float(G.nodes[v]["x"]))
        if haversine(*pts[-1], *u_pt) < haversine(*pts[0], *u_pt):
            pts.reverse()
        return pts
    return [
        (float(G.nodes[u]["y"]), float(G.nodes[u]["x"])),
        (float(G.nodes[v]["y"]), float(G.nodes[v]["x"])),
    ]


def _along_polyline_distance(lat, lon, points, edge_length):
    """Distance along an edge to the closest projection of a report point."""
    if len(points) < 2:
        return 0.0
    lat0 = float(lat)
    px, py = _xy(float(lat), float(lon), lat0)
    segments = []
    total_geometry = 0.0
    for a, b in itertools.pairwise(points):
        ax, ay = _xy(a[0], a[1], lat0)
        bx, by = _xy(b[0], b[1], lat0)
        dx, dy = bx - ax, by - ay
        length = sqrt(dx * dx + dy * dy)
        segments.append((ax, ay, dx, dy, length, total_geometry))
        total_geometry += length
    best = (float("inf"), 0.0)
    for ax, ay, dx, dy, length, offset in segments:
        t = max(
            0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (length * length or 1.0))
        )
        distance = sqrt((px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2)
        if distance < best[0]:
            best = (distance, offset + t * length)
    if total_geometry <= 0:
        return 0.0
    return float(edge_length) * best[1] / total_geometry


def _active(h):
    exp = h.get("expires_at")
    if not exp:
        return True
    try:
        d = datetime.fromisoformat(exp)
        if d.tzinfo is None:
            d = d.replace(tzinfo=UTC)
        return d > datetime.now(UTC)
    except (ValueError, TypeError):
        return True


def snap_hazards(G, hazards):
    snapped = []
    missed = []
    from shapely.geometry import Point

    from backend.spatial import TO_METERS, spatial_index

    index = spatial_index(G)
    if not index.entries:
        return []
    for h in report_confidences(hazards):
        if not _active(h):
            continue
        point = Point(TO_METERS.transform(float(h["lon"]), float(h["lat"])))
        nearby = index.tree.query(point.buffer(50))
        candidates = [index.entries[int(i)] for i in sorted(nearby)]
        if not candidates:
            entry, _, _ = index.nearest_edge((float(h["lat"]), float(h["lon"])))
            candidates = [entry]
        best = (float("inf"), None)
        for u, v, k, _ident, data, _line in candidates:
            pts = _edge_points(G, u, v, data)
            dist = min(
                (
                    _seg_distance(
                        float(h["lat"]), float(h["lon"]), (p1[1], p1[0]), (p2[1], p2[0])
                    )
                    for p1, p2 in itertools.pairwise(pts)
                ),
                default=haversine(float(h["lat"]), float(h["lon"]), *pts[0]),
            )
            if dist < best[0]:
                best = (dist, (u, v, k))
        if best[0] > 40:
            missed.append({"id": h.get("id"), "distance_m": round(best[0], 1)})
        else:
            snapped.append({**h, "_edge": best[1], "_distance_m": best[0]})
    if missed:
        print(f"Warning: hazards more than 40 m from a walking path: {missed}")
    return snapped


def hazard_index(hazards):
    result = {}
    for hazard in hazards:
        edge = hazard.get("_edge")
        if edge:
            result.setdefault(frozenset(edge[:2]), []).append(hazard)
    return result


def _weight(G, u, v, data, profile, hazards, key=None):
    indexed = (
        hazards
        if isinstance(hazards, dict)
        else _HAZARDS_BY_EDGE
        if hazards is _SNAPPED
        else hazard_index(hazards)
    )
    attached = indexed.get(frozenset((u, v)), [])
    facts = []
    tags = lambda value: set(value) if isinstance(value, list) else {value}
    if "steps" in tags(data.get("highway")):
        facts.append({"hazard_type": "stairs", "severity": 1, "confidence": 1})
    if tags(data.get("surface")) & {
        "gravel",
        "dirt",
        "grass",
        "sett",
        "cobblestone",
        "sand",
        "ground",
        "unpaved",
    }:
        facts.append({"hazard_type": "rough_surface", "severity": 1, "confidence": 1})
    return edge_cost(
        {"length": data.get("length", 0), "hazards": [*attached, *facts]}, profile
    )


def edge_cost(edge, profile):
    """Return base length plus penalties for hazards attached to an edge record."""
    cost = float(edge.get("length", 0))
    for h in edge.get("hazards", []):
        mult = profile["multipliers"].get(h["hazard_type"], 0)
        if h.get("path_closed") or mult == "block":
            return float("inf")
    return cost + soft_hazard_cost(edge.get("hazards", []), profile["multipliers"])


def _edge_data(G, u, v, key=None):
    data = G.get_edge_data(u, v)
    if G.is_multigraph():
        return (
            data[key]
            if key in data
            else min(data.values(), key=lambda d: float(d.get("length", 0)))
        )
    return data


def _route_graph(G, profile, hazards, avoid_blocks=False):
    profile_key = tuple(sorted(profile["multipliers"].items()))
    hazard_key = json.dumps(hazards, sort_keys=True, default=str)
    cache_key = (G, profile_key, hazard_key, avoid_blocks)
    with _ROUTE_GRAPH_CACHE_LOCK:
        H = _ROUTE_GRAPH_CACHE.get(cache_key)
        if H is not None:
            _ROUTE_GRAPH_CACHE.move_to_end(cache_key)
    if H is None:
        H = nx.DiGraph()
        H.add_nodes_from(G.nodes(data=True))
        edges = (
            G.edges(keys=True, data=True)
            if G.is_multigraph()
            else ((u, v, None, data) for u, v, data in G.edges(data=True))
        )
        indexed = hazard_index(hazards)
        for u, v, key, data in edges:
            cost = _weight(G, u, v, data, profile, indexed, key)
            if avoid_blocks and cost == float("inf"):
                continue
            if cost == float("inf"):
                cost = BLOCK_COST
            length = float(data.get("length", 0))
            directions = ((u, v), (v, u)) if not G.is_directed() else ((u, v),)
            for a, b in directions:
                if not H.has_edge(a, b) or cost < H[a][b]["cost"]:
                    H.add_edge(a, b, cost=cost, length=length, data=data, key=key)
        with _ROUTE_GRAPH_CACHE_LOCK:
            existing = _ROUTE_GRAPH_CACHE.get(cache_key)
            if existing is None:
                _ROUTE_GRAPH_CACHE[cache_key] = H
                while len(_ROUTE_GRAPH_CACHE) > _ROUTE_GRAPH_CACHE_LIMIT:
                    _ROUTE_GRAPH_CACHE.popitem(last=False)
            else:
                H = existing
                _ROUTE_GRAPH_CACHE.move_to_end(cache_key)
    return H


def _profile_tree(G, target, profile, hazards):
    """Return next-hop routes to target for one mobility profile and hazard snapshot."""
    if all(value == 0 for value in profile["multipliers"].values()):
        hazards = []
    profile_key = tuple(sorted(profile["multipliers"].items()))
    hazard_key = json.dumps(hazards, sort_keys=True, default=str)
    key = (G, target, profile_key, hazard_key)
    with _ROUTE_GRAPH_CACHE_LOCK:
        parent = _PROFILE_TREE_CACHE.get(key)
        if parent is not None:
            _PROFILE_TREE_CACHE.move_to_end(key)
            return parent
    H = _route_graph(G, profile, hazards)
    predecessors, _ = nx.dijkstra_predecessor_and_distance(H, target, weight="cost")
    parent = {node: previous[0] for node, previous in predecessors.items() if previous}
    with _ROUTE_GRAPH_CACHE_LOCK:
        _PROFILE_TREE_CACHE[key] = parent
        while len(_PROFILE_TREE_CACHE) > _PROFILE_TREE_CACHE_LIMIT:
            _PROFILE_TREE_CACHE.popitem(last=False)
    return parent


def warm_profile_routes(places, profiles, hazards=None):
    """Precompute destination trees for every saved place and preset profile."""
    G = load_graph()
    hazards = hazards if hazards is not None else _SNAPPED
    targets = set()
    for place in places:
        try:
            targets.add(nearest_node(G, float(place["lat"]), float(place["lon"])))
        except (KeyError, TypeError, ValueError):
            continue
    for profile in profiles.values():
        for target in targets:
            _profile_tree(G, target, profile, hazards)
    return len(targets) * len(profiles)


def warm_walking_routes(places):
    """Compatibility wrapper for warming walking routes."""
    return warm_profile_routes(
        places, {"walking": {"speed": 1.3, "multipliers": {}}}, []
    )


def _route_nodes(G, start, end, profile, hazards, avoid_blocks=False):
    is_walking = all(value == 0 for value in profile["multipliers"].values())
    route_hazards = [] if is_walking else hazards
    H = _route_graph(G, profile, route_hazards, avoid_blocks=True)
    try:
        origin = nearest_node(G, *start)
        target = nearest_node(G, *end)
        try:
            nodes = nx.shortest_path(H, origin, target, weight="cost")
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            # Compatibility reference fallback is explicitly marked blocked below.
            H = _route_graph(G, profile, route_hazards, avoid_blocks=False)
            nodes = nx.shortest_path(H, origin, target, weight="cost")
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return [], 0, False, {}
    length = sum(float(H[a][b]["length"]) for a, b in itertools.pairwise(nodes))
    edge_map = {(a, b): H[a][b]["data"] for a, b in itertools.pairwise(nodes)}
    return (
        nodes,
        length,
        any(H[a][b]["cost"] >= BLOCK_COST for a, b in itertools.pairwise(nodes)),
        edge_map,
    )


def _points_for(G, nodes, edge_map=None):
    pts = []
    for u, v in itertools.pairwise(nodes):
        data = (edge_map or {}).get((u, v), _edge_data(G, u, v))
        geom = _edge_points(G, u, v, data)
        if pts and haversine(*pts[-1], *geom[0]) < 1:
            geom = geom[1:]
        pts.extend(geom)
    if len(nodes) == 1:
        pts = [(float(G.nodes[nodes[0]]["y"]), float(G.nodes[nodes[0]]["x"]))]
    return [[a, b] for a, b in pts]


def _path_hazards(G, nodes, hazards):
    pairs = {frozenset((u, v)) for u, v in itertools.pairwise(nodes)}
    return [h for h in hazards if h.get("_edge") and frozenset(h["_edge"][:2]) in pairs]


def route(G, start, end, profile, hazards=None):
    hazards = hazards if hazards is not None else _SNAPPED
    nodes, length, blocked, edge_map = _route_nodes(G, start, end, profile, hazards)
    if not nodes:
        return {
            "points": [],
            "length_m": 0,
            "minutes": 0,
            "hazards": [],
            "blocked": True,
            "message": "No route found",
        }
    on_route = _path_hazards(G, nodes, hazards)
    edge_info = {}
    for u, v in itertools.pairwise(nodes):
        data = edge_map[(u, v)]
        edge_info[(u, v)] = {
            "name": data.get("name"),
            "length": float(data.get("length", 0)),
            "points": _edge_points(G, u, v, data),
        }
    coords = {n: (float(G.nodes[n]["y"]), float(G.nodes[n]["x"])) for n in nodes}
    return {
        "points": _points_for(G, nodes, edge_map),
        "length_m": round(length, 1),
        "minutes": round(length / profile["speed"] / 60, 1),
        "hazards": [
            {k: v for k, v in h.items() if not k.startswith("_")} for h in on_route
        ],
        "_route_hazards": on_route,
        "_edge_info": edge_info,
        "_coords": coords,
        "blocked": blocked,
        "message": "no accessible route found" if blocked else None,
        "_nodes": nodes,
    }


def _bearing(a, b):
    lat1, lat2 = radians(a[0]), radians(b[0])
    dl = radians(b[1] - a[1])
    y = sin(dl) * cos(lat2)
    x = cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(dl)
    return (degrees(atan2(y, x)) + 360) % 360


def steps(route_data):
    nodes = route_data.get("_nodes", [])
    pts = route_data.get("points", [])
    hazards = route_data.get("_route_hazards", [])
    if len(nodes) < 2 or len(pts) < 2:
        return []
    out = []
    accum = 0.0
    last_b = None
    previous_name = None
    last_loc = pts[0]
    hazard_edges = {}
    for h in hazards:
        edge = h.get("_edge")
        if edge:
            hazard_edges.setdefault(frozenset(edge[:2]), []).append(h)
    for u, v in itertools.pairwise(nodes):
        # Route data retains edge names and geometry without exposing the graph in the API response.
        edge_info = route_data.get("_edge_info", {}).get((u, v), {})
        name = edge_info.get("name")
        if isinstance(name, (tuple, list)):
            name = name[0] if name else None
        name = str(name).replace("_", " ") if name else None
        geometry = edge_info.get("points") or [
            last_loc,
            [float(route_data["_coords"][v][0]), float(route_data["_coords"][v][1])],
        ]
        if (
            float(edge_info.get("length", haversine(*geometry[0], *geometry[-1])))
            < 0.05
        ):
            continue
        bearing = _bearing(geometry[0], geometry[-1])
        delta = 0 if last_b is None else (bearing - last_b + 180) % 360 - 180
        # Merge bends on the same named street. Suppress short, shallow
        # geometry jitter, but retain sharp turns even on short approaches.
        turned = (
            last_b is not None
            and abs(delta) >= 25
            and (name != previous_name or not name or abs(delta) >= 120)
            and (accum >= 10 or abs(delta) >= 60)
        )
        if turned:
            instruction = (
                "Bear "
                if abs(delta) < 60
                else "Turn "
                if abs(delta) < 120
                else "Sharp "
            ) + ("left" if delta < 0 else "right")
            if name and name != previous_name:
                instruction += f" onto {name}"
            out.append(
                {
                    "instruction": instruction,
                    "distance_m": round(accum, 1),
                    "lat": last_loc[0],
                    "lon": last_loc[1],
                }
            )
            accum = 0
        elif last_b is None:
            instruction = "Continue" + (f" on {name}" if name else " straight")
            out.append(
                {
                    "instruction": instruction,
                    "distance_m": 0,
                    "lat": last_loc[0],
                    "lon": last_loc[1],
                }
            )
        edge_length = float(
            edge_info.get("length", haversine(*geometry[0], *geometry[-1]))
        )
        for h in hazard_edges.get(frozenset((u, v)), []):
            kind = h["hazard_type"].replace("_", " ").title()
            along = _along_polyline_distance(h["lat"], h["lon"], geometry, edge_length)
            out.append(
                {
                    "instruction": f"{kind} ahead in about {round(along)} m",
                    "distance_m": round(along, 1),
                    "lat": h["lat"],
                    "lon": h["lon"],
                    "hazard_id": h["id"],
                }
            )
        accum += edge_length
        last_b = bearing
        last_loc = geometry[-1]
        previous_name = name
    out.append(
        {
            "instruction": "You have arrived",
            "distance_m": round(accum, 1),
            "lat": pts[-1][0],
            "lon": pts[-1][1],
        }
    )
    return out


def compare(G, start, end, profile, max_alternatives=3):
    from backend.routing import plan

    return plan(
        G, start, end, profile, _read_hazards(), max_alternatives=max_alternatives
    )


def _read_hazards():
    import json

    p = ROOT / "data" / "hazards.json"
    try:
        return [h for h in json.loads(p.read_text(encoding="utf-8")) if _active(h)]
    except (OSError, ValueError):
        return []


def refresh_hazards(hazards=None):
    global _SNAPPED, _SNAP_SOURCE, _HAZARDS_BY_EDGE
    _SNAPPED = snap_hazards(
        load_graph(), hazards if hazards is not None else _read_hazards()
    )
    _HAZARDS_BY_EDGE = hazard_index(_SNAPPED)
    _SNAP_SOURCE = object()
    with _ROUTE_GRAPH_CACHE_LOCK:
        _ROUTE_GRAPH_CACHE.clear()
        _PROFILE_TREE_CACHE.clear()
    from backend.routing import clear_routing_caches

    clear_routing_caches()
    return _SNAPPED
