"""Simple length-plus-penalty router.

The API plans routes with ``backend.routing.plan``. This router predates it and is
kept as a small, auditable baseline: regression tests use it to pin down how hazard
penalties, hard blocks and hazard announcements behave.
"""

import itertools
import json
from collections import OrderedDict
from threading import RLock

import networkx as nx

from backend import config, storage
from backend.geo import haversine
from backend.graph import edge_points, load_graph, nearest_node, node_point, snap_hazards
from backend.guidance import EdgeGeometry, RoutePath
from backend.profiles import soft_hazard_cost
from backend.routing import ROUGH_SURFACES, clear_routing_caches, osm_tags

_snapped_hazards = []
_hazards_by_edge = {}
_cost_graphs = OrderedDict()
_cost_graphs_lock = RLock()


def hazard_index(hazards):
    """Group snapped hazards by undirected edge (frozenset of its two nodes)."""
    result = {}
    for hazard in hazards:
        edge = hazard.get("_edge")
        if edge:
            result.setdefault(frozenset(edge[:2]), []).append(hazard)
    return result


def edge_cost(edge, profile):
    """Return an edge's length plus hazard penalties, or infinity if it is blocked."""
    hazards = edge.get("hazards", [])
    for hazard in hazards:
        multiplier = profile["multipliers"].get(hazard["hazard_type"], 0)
        if hazard.get("path_closed") or multiplier == "block":
            return float("inf")
    return float(edge.get("length", 0)) + soft_hazard_cost(hazards, profile["multipliers"])


def edge_weight(graph, u, v, data, profile, hazards_by_edge, key=None):
    """Cost of one graph edge, including barriers mapped in OpenStreetMap tags."""
    attached = hazards_by_edge.get(frozenset((u, v)), [])
    mapped = []
    if "steps" in osm_tags(data.get("highway")):
        mapped.append({"hazard_type": "stairs", "severity": 1, "confidence": 1})
    if osm_tags(data.get("surface")) & ROUGH_SURFACES:
        mapped.append({"hazard_type": "rough_surface", "severity": 1, "confidence": 1})
    return edge_cost({"length": data.get("length", 0), "hazards": [*attached, *mapped]}, profile)


def cost_graph(graph, profile, hazards, avoid_blocks=False):
    """Return a cached directed graph whose edges carry a ``cost`` for this profile.

    Blocked edges are dropped when ``avoid_blocks`` is True, otherwise they are kept
    with BLOCK_COST so a reference route can still be drawn.
    """
    cache_key = (
        graph,
        tuple(sorted(profile["multipliers"].items())),
        json.dumps(hazards, sort_keys=True, default=str),
        avoid_blocks,
    )
    with _cost_graphs_lock:
        cached = _cost_graphs.get(cache_key)
        if cached is not None:
            _cost_graphs.move_to_end(cache_key)
            return cached

    weighted = nx.DiGraph()
    weighted.add_nodes_from(graph.nodes(data=True))
    if graph.is_multigraph():
        edges = graph.edges(keys=True, data=True)
    else:
        edges = ((u, v, None, data) for u, v, data in graph.edges(data=True))
    indexed = hazard_index(hazards)
    for u, v, key, data in edges:
        cost = edge_weight(graph, u, v, data, profile, indexed, key)
        if cost == float("inf"):
            if avoid_blocks:
                continue
            cost = config.BLOCK_COST
        length = float(data.get("length", 0))
        directions = ((u, v),) if graph.is_directed() else ((u, v), (v, u))
        for a, b in directions:
            if not weighted.has_edge(a, b) or cost < weighted[a][b]["cost"]:
                weighted.add_edge(a, b, cost=cost, length=length, data=data, key=key)

    with _cost_graphs_lock:
        cached = _cost_graphs.setdefault(cache_key, weighted)
        _cost_graphs.move_to_end(cache_key)
        while len(_cost_graphs) > config.ROUTE_NETWORK_CACHE_SIZE:
            _cost_graphs.popitem(last=False)
    return cached


def _is_walking(profile):
    return all(value == 0 for value in profile["multipliers"].values())


def _shortest_path(graph, start, end, profile, hazards):
    """Return (nodes, weighted graph) for the cheapest permitted path, or ([], None).

    Falls back to a path through blocked edges only when no permitted path exists;
    such a path is reported as blocked.
    """
    route_hazards = [] if _is_walking(profile) else hazards
    origin = nearest_node(graph, *start)
    target = nearest_node(graph, *end)
    for avoid_blocks in (True, False):
        weighted = cost_graph(graph, profile, route_hazards, avoid_blocks=avoid_blocks)
        try:
            return nx.shortest_path(weighted, origin, target, weight="cost"), weighted
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            continue
    return [], None


def _build_path(graph, nodes, weighted, hazards):
    on_route = {frozenset(pair) for pair in itertools.pairwise(nodes)}
    edges = {}
    for u, v in itertools.pairwise(nodes):
        data = weighted[u][v]["data"]
        edges[(u, v)] = EdgeGeometry(
            length=float(data.get("length", 0)),
            points=edge_points(graph, u, v, data),
            name=data.get("name"),
        )
    return RoutePath(
        nodes=nodes,
        points=_route_points(graph, nodes, weighted),
        edges=edges,
        coords={node: node_point(graph, node) for node in nodes},
        hazards=[h for h in hazards if h.get("_edge") and frozenset(h["_edge"][:2]) in on_route],
    )


def route_path(graph, start, end, profile, hazards=None):
    """Plan a route and return its internal RoutePath, or None if no path exists."""
    hazards = _snapped_hazards if hazards is None else hazards
    nodes, weighted = _shortest_path(graph, start, end, profile, hazards)
    return _build_path(graph, nodes, weighted, hazards) if nodes else None


def route(graph, start, end, profile, hazards=None):
    """Plan a route and return the public result dictionary."""
    hazards = _snapped_hazards if hazards is None else hazards
    nodes, weighted = _shortest_path(graph, start, end, profile, hazards)
    if not nodes:
        return {
            "points": [],
            "length_m": 0,
            "minutes": 0,
            "hazards": [],
            "blocked": True,
            "message": "No route found",
        }
    path = _build_path(graph, nodes, weighted, hazards)
    pairs = list(itertools.pairwise(nodes))
    length = sum(float(weighted[a][b]["length"]) for a, b in pairs)
    blocked = any(weighted[a][b]["cost"] >= config.BLOCK_COST for a, b in pairs)
    return {
        "points": path.points,
        "length_m": round(length, 1),
        "minutes": round(length / profile["speed"] / 60, 1),
        "hazards": [{k: v for k, v in h.items() if not k.startswith("_")} for h in path.hazards],
        "blocked": blocked,
        "message": "no accessible route found" if blocked else None,
    }


def _route_points(graph, nodes, weighted):
    if len(nodes) == 1:
        return [list(node_point(graph, nodes[0]))]
    points = []
    for u, v in itertools.pairwise(nodes):
        data = weighted[u][v]["data"]
        shape = edge_points(graph, u, v, data)
        if points and haversine(*points[-1], *shape[0]) < 1:
            shape = shape[1:]
        points.extend(shape)
    return [[lat, lon] for lat, lon in points]


def refresh_hazards(hazards=None):
    """Re-snap reports and clear every cached weighted graph."""
    global _snapped_hazards, _hazards_by_edge
    if hazards is None:
        hazards = storage.read_active_hazards()
    _snapped_hazards = snap_hazards(load_graph(), hazards)
    _hazards_by_edge = hazard_index(_snapped_hazards)
    with _cost_graphs_lock:
        _cost_graphs.clear()
    clear_routing_caches()
    return _snapped_hazards
