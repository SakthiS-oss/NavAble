"""Read-only NetworkX adjacency overlays for a few virtual endpoint edges."""

from collections import ChainMap
from collections.abc import Mapping

import networkx as nx


class _Neighbors(Mapping):
    def __init__(self, base, extra, excluded):
        self.base, self.extra, self.excluded = base, extra, excluded

    def __getitem__(self, node):
        edges = {
            key: data
            for key, data in self.base.get(node, {}).items()
            if key[0] not in self.excluded
        }
        edges.update(self.extra.get(node, {}))
        if not edges:
            raise KeyError(node)
        return edges

    def __iter__(self):
        seen = set()
        for node, edges in self.base.items():
            if any(key[0] not in self.excluded for key in edges):
                seen.add(node)
                yield node
        for node in self.extra:
            if node not in seen:
                yield node

    def __len__(self):
        return sum(1 for _ in self)


class _Adjacency(Mapping):
    def __init__(self, base, extra, excluded, touched):
        self.base, self.extra, self.excluded, self.touched = base, extra, excluded, touched

    def __getitem__(self, node):
        if node not in self.touched:
            # Untouched nodes share the cached base adjacency directly; the frozen
            # overlay never writes through it.
            return self.base[node]
        if node not in self.base and node not in self.extra:
            raise KeyError(node)
        return _Neighbors(self.base.get(node, {}), self.extra.get(node, {}), self.excluded)

    def __iter__(self):
        return iter(ChainMap(self.base, self.extra))

    def __len__(self):
        return len(ChainMap(self.base, self.extra))


def endpoint_overlay(base, extra, excluded, excluded_nodes):
    """Compose immutable cached edges and request-local edges without O(E) copies.

    NetworkX's graph views use these same _node/_succ/_pred mapping interfaces.
    ``excluded_nodes`` are the base nodes at either end of the ``excluded`` physical
    edges. Only those nodes and the request-local ones get a filtered adjacency;
    every other node returns the base adjacency unchanged, so shortest-path searches
    pay nothing extra for the overlay.
    """
    touched = set(excluded_nodes) | set(extra._node)
    graph = nx.MultiDiGraph()
    graph._node = ChainMap(base._node, extra._node)
    graph._succ = _Adjacency(base._succ, extra._succ, excluded, touched)
    graph._pred = _Adjacency(base._pred, extra._pred, excluded, touched)
    return nx.freeze(graph)
