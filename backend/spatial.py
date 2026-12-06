"""Reusable spatial indexes for immutable, loaded walking graphs.

Graph topology/coordinates are immutable after load. Call clear_spatial_indexes()
when mutating a graph in an importer or test; a new graph gets a new index.
"""

import math
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import LineString, Point

TO_METERS = Transformer.from_crs(4326, 32618, always_xy=True)
TO_WGS = Transformer.from_crs(32618, 4326, always_xy=True)


def unit_point(lat, lon):
    lat, lon = math.radians(lat), math.radians(lon)
    return (math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat))


@dataclass
class SpatialIndex:
    entries: list
    tree: STRtree
    nodes: list
    wgs_points: dict
    node_tree: cKDTree | None

    def nearest_edge(self, latlon):
        lat, lon = latlon
        if not math.isfinite(lat) or not math.isfinite(lon):
            raise ValueError("Invalid coordinates")
        if not self.entries:
            raise ValueError("Walking map is empty")
        point = Point(TO_METERS.transform(lon, lat))
        # Preserve the original scan's insertion-order tie breaking at intersections.
        indices = self.tree.query_nearest(point, all_matches=True)
        i = min(int(index) for index in indices)
        entry = self.entries[i]
        return entry, entry[5].project(point), entry[5].distance(point)

    def nearest_node(self, lat, lon):
        if self.node_tree is None:
            raise ValueError("Walking map is empty")
        point = unit_point(lat, lon)
        distance, index = self.node_tree.query(point)
        ties = self.node_tree.query_ball_point(point, float(distance) + 1e-14)
        if len(ties) > 1:
            index = min(
                ties, key=lambda i: (np.linalg.norm(self.node_tree.data[i] - point), i)
            )
        return self.nodes[int(index)]


@lru_cache(maxsize=4)
def spatial_index(graph):
    from backend.graph import _edge_points

    entries = []
    wgs_points = {}
    edges = (
        graph.edges(keys=True, data=True)
        if graph.is_multigraph()
        else ((u, v, None, data) for u, v, data in graph.edges(data=True))
    )
    for a, b, key, data in edges:
        u, v = sorted((a, b))
        data = dict(data)
        # Raw geometry plus OSMnx's reversal flag establishes the OSM way direction.
        raw = data.get("geometry")
        reversed_way = data.get("reversed")
        if raw is not None and isinstance(reversed_way, bool):
            first = raw.coords[0]
            aligned = (
                abs(first[0] - graph.nodes[u]["x"])
                + abs(first[1] - graph.nodes[u]["y"])
                < 1e-7
            )
            data["_incline_sign"] = (-1 if reversed_way else 1) * (1 if aligned else -1)
        points = _edge_points(graph, u, v, data)
        line = LineString([TO_METERS.transform(lon, lat) for lat, lon in points])
        if line.length:
            ident = f"{u}:{v}:{key}"
            entries.append((u, v, key, ident, data, line))
            lons, lats = TO_WGS.transform(*line.xy)
            wgs_points[ident] = [
                [lat, lon] for lon, lat in zip(lons, lats, strict=True)
            ]
    nodes = list(graph.nodes)
    positions = [
        unit_point(float(graph.nodes[n]["y"]), float(graph.nodes[n]["x"]))
        for n in nodes
    ]
    return SpatialIndex(
        entries,
        STRtree([e[5] for e in entries]),
        nodes,
        wgs_points,
        cKDTree(positions) if positions else None,
    )


def clear_spatial_indexes():
    spatial_index.cache_clear()
