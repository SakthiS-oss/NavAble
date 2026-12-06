"""Bounded, deterministic diverse path search on an already filtered graph."""

import itertools

import networkx as nx


def segments(network, nodes):
    parts = {}
    for a, b in itertools.pairwise(nodes):
        key, data = min(network[a][b].items(), key=lambda pair: pair[1]["cost"])
        # Direction-independent physical segment identity measures shared length.
        parts[(frozenset((a, b)), key)] = data["length"]
    return parts


def diverse_paths(network, count=3):
    """Return at most count simple paths, with <70% shared length of either path.

    NetworkX does not implement shortest_simple_paths on MultiDiGraphs. Collapse
    each parallel pair to its least-cost allowed edge, retaining segment metadata.
    Examine at most 24 candidates, so a dense graph cannot enumerate indefinitely.
    """
    if not 1 <= count <= 3:
        raise ValueError("Request between one and three alternatives")
    try:
        primary = nx.shortest_path(network, "origin", "destination", weight="cost")
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return []
    accepted = [primary]
    parts = [segments(network, primary)]
    if count == 1 or not sum(parts[0].values()):
        return accepted
    simple = nx.DiGraph()
    simple.add_nodes_from(network.nodes)
    for a, b, key, data in network.edges(keys=True, data=True):
        if not simple.has_edge(a, b) or data["cost"] < simple[a][b]["cost"]:
            simple.add_edge(a, b, cost=data["cost"])
    seen = {tuple(primary)}
    for candidate in itertools.islice(
        nx.shortest_simple_paths(simple, "origin", "destination", weight="cost"), 24
    ):
        signature = tuple(candidate)
        if signature in seen:
            continue
        seen.add(signature)
        candidate_parts = segments(network, candidate)
        length = sum(candidate_parts.values())
        if any(
            sum(min(v, old.get(k, 0)) for k, v in candidate_parts.items())
            / max(1e-9, min(length, sum(old.values())))
            >= 0.7
            for old in parts
        ):
            continue
        accepted.append(candidate)
        parts.append(candidate_parts)
        if len(accepted) >= count:
            break
    return accepted
