"""Offline performance and invalidation tests on synthetic walking graphs."""

import time
from unittest.mock import patch

import networkx as nx

from backend import geo, graph, routing, storage
from backend import reference_routing as legacy
from backend.capabilities import Capabilities, profile_with_capabilities
from backend.profiles import PROFILE_SETTINGS
from backend.spatial import spatial_index


def grid():
    g = nx.MultiGraph()
    for row in range(32):
        for col in range(33):
            node = row * 33 + col
            g.add_node(node, x=-76.945 + col * 0.0001, y=38.985 + row * 0.0001)
            for other in ([node - 1] if col else []) + ([node - 33] if row else []):
                g.add_edge(
                    other,
                    node,
                    key=0,
                    highway="footway",
                    surface="asphalt",
                    length=10,
                    max_uphill_pct=0,
                    max_downhill_pct=0,
                    accessibility_assessed=True,
                )
    return g


def caps(**kwargs):
    return profile_with_capabilities(PROFILE_SETTINGS["walking"], Capabilities(**kwargs))


def reports(g):
    result = []
    for i, (u, v) in enumerate(list(g.edges())[:200]):
        a, b = g.nodes[u], g.nodes[v]
        result.append(
            {
                "id": f"h{i}",
                "lat": (a["y"] + b["y"]) / 2,
                "lon": (a["x"] + b["x"]) / 2,
                "hazard_type": "rough_surface",
                "severity": 3,
                "source": "app",
            }
        )
    return result


def endpoints(g):
    return tuple((g.nodes[n]["y"], g.nodes[n]["x"]) for n in (0, max(g.nodes)))


def test_2k_edges_200_reports_within_budget():
    g = grid()
    hazards = reports(g)
    start, end = endpoints(g)
    spatial_index(g)
    began = time.perf_counter()
    result = routing.plan(g, start, end, caps(rough_surface="avoid"), hazards, grade_data={})
    cold = time.perf_counter() - began
    began = time.perf_counter()
    repeated = routing.plan(g, start, end, caps(rough_surface="avoid"), hazards, grade_data={})
    warm = time.perf_counter() - began
    print(
        f"route benchmark: {g.number_of_edges()} edges, 200 hazards; first={cold * 1000:.1f} ms, cached={warm * 1000:.1f} ms"
    )
    assert not result["profile_route"]["blocked"]
    assert repeated == result
    # The first request builds the cached base networks; later ones reuse them.
    assert cold < 0.5
    assert warm < 0.2


def test_repeated_requests_only_recompute_endpoint_edges():
    g = grid()
    start, end = endpoints(g)
    hazards = reports(g)
    p = caps()
    routing.plan(g, start, end, p, hazards, grade_data={})
    with (
        patch.object(routing, "_section", wraps=routing._section) as sections,
        patch.object(routing, "_nearest_path_edge", wraps=routing._nearest_path_edge) as snap,
    ):
        routing.plan(g, start, end, p, hazards, grade_data={})
    assert sections.call_count <= 4
    assert snap.call_count == 2


def test_report_edits_and_expiry_change_cached_route():
    from tests.test_personalized_routing import A, B, campus_graph

    g = campus_graph()
    p = caps(rough_surface="block")
    clear = routing.plan(g, A, B, p, grade_data={})
    h = {
        "id": "closure",
        "lat": A[0],
        "lon": (A[1] + B[1]) / 2,
        "hazard_type": "rough_surface",
        "severity": 3,
        "source": "app",
    }
    affected = routing.plan(g, A, B, p, [h], grade_data={})
    assert affected["profile_route"]["length_m"] > clear["profile_route"]["length_m"]
    changed = {**h, "hazard_type": "other"}
    assert (
        routing.plan(g, A, B, p, [changed], grade_data={})["profile_route"]["length_m"]
        == clear["profile_route"]["length_m"]
    )
    expired = {**h, "expires_at": "2000-01-01T00:00:00Z"}
    assert (
        routing.plan(g, A, B, p, [expired], grade_data={})["profile_route"]["length_m"]
        == clear["profile_route"]["length_m"]
    )
    assert (
        routing.plan(g, A, B, p, [], grade_data={})["profile_route"]["length_m"]
        == clear["profile_route"]["length_m"]
    )


def test_personal_choices_and_grade_changes_do_not_reuse_wrong_base():
    from tests.test_personalized_routing import A, B, campus_graph

    g = campus_graph()
    direct = routing.plan(g, A, B, caps(), grade_data={})
    restricted = routing.plan(g, A, B, caps(max_uphill_pct=3), grade_data={})
    assert restricted["profile_route"]["length_m"] > direct["profile_route"]["length_m"]
    grades = {"1:2:0": {"max_uphill_pct": 0, "max_downhill_pct": 0}}
    restored = routing.plan(g, A, B, caps(max_uphill_pct=3), grade_data=grades)
    assert restored["profile_route"]["length_m"] == direct["profile_route"]["length_m"]


def test_parallel_paths_survive_endpoint_splitting_and_cache_isolation():
    from tests.test_personalized_routing import A, B, campus_graph

    g = campus_graph(stairs=True)
    g.add_edge(1, 2, key=1, highway="footway", surface="asphalt", length=87)
    p = caps(stairs="block")
    result = routing.plan(g, A, B, p, grade_data={})
    assert not result["profile_route"]["blocked"]
    assert result["profile_route"]["length_m"] < 100
    # A short interior route must not leave virtual nodes in the cached base.
    routing.plan(g, (A[0], A[1] + 0.0001), (B[0], B[1] - 0.0001), p, grade_data={})
    assert routing.plan(g, A, B, p, grade_data={}) == result


def test_legacy_weights_receive_index_not_full_hazard_list():
    g = grid()
    hazards = graph.snap_hazards(g, reports(g))
    p = caps()
    with patch.object(legacy, "edge_weight", wraps=legacy.edge_weight) as weight:
        legacy.cost_graph(g, p, hazards)
    assert all(isinstance(call.args[5], dict) for call in weight.call_args_list)
    assert len(weight.call_args_list) == g.number_of_edges()


def test_indexed_nearest_node_and_edge_match_brute_force():
    g = grid()
    index = spatial_index(g)
    lat, lon = 38.98624, -76.94327
    expected = min(
        g.nodes,
        key=lambda n: geo.haversine(lat, lon, g.nodes[n]["y"], g.nodes[n]["x"]),
    )
    assert graph.nearest_node(g, lat, lon) == expected
    from shapely.geometry import Point

    from backend.spatial import TO_METERS

    point = Point(TO_METERS.transform(lon, lat))
    expected_edge = min(index.entries, key=lambda entry: entry[5].distance(point))
    assert index.nearest_edge((lat, lon))[0][3] == expected_edge[3]


def test_avoid_report_ids_and_report_movement_invalidate_base():
    from tests.test_personalized_routing import A, B, campus_graph

    g = campus_graph()
    report = {
        "id": "issue",
        "lat": A[0],
        "lon": (A[1] + B[1]) / 2,
        "hazard_type": "other",
        "severity": 1,
        "source": "app",
    }
    normal = routing.plan(g, A, B, caps(), [report], grade_data={})
    avoided = routing.plan(g, A, B, caps(), [report], grade_data={}, avoid_report_ids=["issue"])
    assert avoided["profile_route"]["length_m"] > normal["profile_route"]["length_m"]
    moved = {**report, "lat": 38.9855, "lon": -76.94475}
    shifted = routing.plan(g, A, B, caps(), [moved], grade_data={}, avoid_report_ids=["issue"])
    assert shifted["profile_route"]["length_m"] == normal["profile_route"]["length_m"]


def test_refresh_clears_bases_and_rebuilds_hazard_lookup():
    g = grid()
    start, end = endpoints(g)
    routing.plan(g, start, end, caps(), reports(g), grade_data={})
    assert routing._networks
    with patch.object(legacy, "load_graph", return_value=g):
        snapped = legacy.refresh_hazards(reports(g))
    assert not routing._networks
    assert sum(map(len, legacy._hazards_by_edge.values())) == len(snapped)
    assert not legacy._cost_graphs


def test_cached_expiring_report_stops_affecting_next_request():
    from tests.test_personalized_routing import A, B, campus_graph

    g = campus_graph()
    report = {
        "id": "expiring",
        "lat": A[0],
        "lon": (A[1] + B[1]) / 2,
        "hazard_type": "rough_surface",
        "severity": 3,
        "source": "app",
        "expires_at": "2030-01-01T00:00:00Z",
    }
    with patch.object(storage, "is_active", return_value=True):
        before = routing.plan(g, A, B, caps(rough_surface="block"), [report], grade_data={})
    with patch.object(storage, "is_active", return_value=False):
        after = routing.plan(g, A, B, caps(rough_surface="block"), [report], grade_data={})
    assert after["profile_route"]["length_m"] < before["profile_route"]["length_m"]


def test_response_mutation_cannot_change_cached_routes():
    from tests.test_personalized_routing import A, B, campus_graph

    g = campus_graph()
    report = {
        "id": "test",
        "lat": A[0],
        "lon": (A[1] + B[1]) / 2,
        "hazard_type": "other",
        "severity": 1,
        "source": "app",
    }
    first = routing.plan(g, A, B, caps(), [report], grade_data={})
    first["profile_route"]["points"][0][0] = 0
    first["profile_route"]["hazards"][0]["severity"] = 99
    second = routing.plan(g, A, B, caps(), [report], grade_data={})
    assert second["profile_route"]["points"][0][0] > 38
    assert second["profile_route"]["hazards"][0]["severity"] == 1
