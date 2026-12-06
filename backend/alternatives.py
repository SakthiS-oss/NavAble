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


# Each time a path is found, its segments cost this much more in the next search.
PENALTY_FACTOR = 2.0
# Searches per requested alternative. Each is one ordinary shortest-path search.
SEARCHES_PER_ALTERNATIVE = 3


def _overlaps(candidate_parts, accepted_parts):
    length = sum(candidate_parts.values())
    return any(
        sum(min(v, old.get(k, 0)) for k, v in candidate_parts.items())
        / max(1e-9, min(length, sum(old.values())))
        >= 0.7
        for old in accepted_parts
    )


def diverse_paths(network, count=3):
    """Return at most count simple paths, with <70% shared length of either path.

    Uses the penalty method: after each search, the segments of the path it found
    cost more, so the next search is pushed onto different streets. This needs only a
    few ordinary shortest-path searches, where enumerating k-shortest simple paths
    needed one search per node of every candidate and took seconds on long trips.
    Paths are always found on the given (already filtered) network, so restrictions
    and closures apply to every alternative. Results after the first are ordered by
    their true cost.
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

    penalty = {}

    def penalized(u, v, edges):
        return min(attrs["cost"] for attrs in edges.values()) * penalty.get(frozenset((u, v)), 1)

    def penalize(nodes):
        for a, b in itertools.pairwise(nodes):
            pair = frozenset((a, b))
            penalty[pair] = penalty.get(pair, 1) * PENALTY_FACTOR

    seen = {tuple(primary)}
    penalize(primary)
    for _ in range(SEARCHES_PER_ALTERNATIVE * (count - 1)):
        candidate = nx.shortest_path(network, "origin", "destination", weight=penalized)
        penalize(candidate)
        signature = tuple(candidate)
        if signature in seen:
            continue
        seen.add(signature)
        candidate_parts = segments(network, candidate)
        if _overlaps(candidate_parts, parts):
            continue
        accepted.append(candidate)
        parts.append(candidate_parts)
        if len(accepted) >= count:
            break
    true_cost = {tuple(nodes): _cost(network, nodes) for nodes in accepted}
    return [primary, *sorted(accepted[1:], key=lambda nodes: true_cost[tuple(nodes)])]


def _cost(network, nodes):
    return sum(
        min(attrs["cost"] for attrs in network[a][b].values())
        for a, b in itertools.pairwise(nodes)
    )
