"""Loading the campus walking graph and attaching hazard reports to its edges."""

import itertools
import logging

import osmnx as ox

from backend import config
from backend.geo import haversine, point_segment_distance
from backend.profiles import report_confidences
from backend.storage import is_active

logger = logging.getLogger(__name__)

_graph = None


def load_graph():
    """Return the cached campus walking graph, downloading it once if needed."""
    global _graph
    if _graph is not None:
        return _graph
    if config.GRAPH_FILE.exists():
        graph = ox.load_graphml(config.GRAPH_FILE).to_undirected()
    else:
        logger.info("Downloading the campus walking graph from OpenStreetMap")
        config.GRAPH_FILE.parent.mkdir(parents=True, exist_ok=True)
        graph = ox.graph_from_point(
            config.CAMPUS_CENTER,
            dist=config.CAMPUS_GRAPH_RADIUS_M,
            network_type="walk",
            simplify=True,
        ).to_undirected()
        ox.save_graphml(graph, config.GRAPH_FILE)

    from backend.spatial import spatial_index

    spatial_index(graph)  # Build the index now instead of on the first request.
    _graph = graph
    return _graph


def node_point(graph, node):
    """Return a node's (lat, lon)."""
    data = graph.nodes[node]
    return float(data["y"]), float(data["x"])


def nearest_node(graph, lat, lon):
    from backend.spatial import spatial_index

    return spatial_index(graph).nearest_node(lat, lon)


def edge_points(graph, u, v, data):
    """Return an edge's shape as [(lat, lon), ...] running from u to v."""
    geometry = data.get("geometry")
    if geometry is None:
        return [node_point(graph, u), node_point(graph, v)]
    points = [(float(y), float(x)) for x, y in geometry.coords]
    start = node_point(graph, u)
    if haversine(*points[-1], *start) < haversine(*points[0], *start):
        points.reverse()
    return points


def _distance_to_edge(graph, lat, lon, u, v, data):
    points = edge_points(graph, u, v, data)
    distances = (point_segment_distance(lat, lon, a, b) for a, b in itertools.pairwise(points))
    return min(distances, default=haversine(lat, lon, *points[0]))


def snap_hazards(graph, hazards):
    """Attach each active report to its nearest edge.

    Returns copies of the reports with ``_edge`` (u, v, key) and ``_distance_m`` added.
    Reports further than HAZARD_SNAP_RADIUS_M from every edge are logged and skipped.
    """
    from shapely.geometry import Point

    from backend.spatial import TO_METERS, spatial_index

    index = spatial_index(graph)
    if not index.entries:
        return []

    snapped = []
    too_far = []
    for hazard in report_confidences(hazards):
        if not is_active(hazard):
            continue
        lat, lon = float(hazard["lat"]), float(hazard["lon"])
        point = Point(TO_METERS.transform(lon, lat))
        nearby = index.tree.query(point.buffer(config.HAZARD_SEARCH_BUFFER_M))
        candidates = [index.entries[int(i)] for i in sorted(nearby)]
        if not candidates:
            candidates = [index.nearest_edge((lat, lon))[0]]

        best_distance, best_edge = float("inf"), None
        for u, v, key, _ident, data, _line in candidates:
            distance = _distance_to_edge(graph, lat, lon, u, v, data)
            if distance < best_distance:
                best_distance, best_edge = distance, (u, v, key)

        if best_distance > config.HAZARD_SNAP_RADIUS_M:
            too_far.append({"id": hazard.get("id"), "distance_m": round(best_distance, 1)})
        else:
            snapped.append({**hazard, "_edge": best_edge, "_distance_m": best_distance})

    if too_far:
        logger.warning(
            "Ignoring hazards more than %s m from a walking path: %s",
            config.HAZARD_SNAP_RADIUS_M,
            too_far,
        )
    return snapped
