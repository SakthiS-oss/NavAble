import itertools

import networkx as nx

from backend.alternatives import diverse_paths
from backend.routing import plan
from tests.test_personalized_routing import profile


def corridors(stairs=False):
    g = nx.MultiGraph()
    g.add_node(0, x=-76.945, y=38.985)
    g.add_node(4, x=-76.941, y=38.985)
    for node, lat in [(1, 38.984), (2, 38.985), (3, 38.986)]:
        g.add_node(node, x=-76.943, y=lat)
        for a, b in [(0, node), (node, 4)]:
            g.add_edge(
                a,
                b,
                key=0,
                highway="steps" if stairs else "footway",
                surface="asphalt",
                max_uphill_pct=0,
                max_downhill_pct=0,
                accessibility_assessed=True,
            )
    return g


def test_three_distinct_accessible_routes_are_ranked_and_explained():
    g = corridors()
    r = plan(
        g,
        (38.985, -76.945),
        (38.985, -76.941),
        profile(),
        grade_data={},
        max_alternatives=3,
    )
    assert len(r["alternatives"]) == 3
    assert [p["cost"] for p in r["alternatives"]] == sorted(
        p["cost"] for p in r["alternatives"]
    )
    for p in r["alternatives"]:
        assert not p["blocked"]
        assert p["steps"]
        assert p["reason"]
        assert p["length_m"] > 0
    for a, b in itertools.combinations(r["alternatives"], 2):
        assert a["points"] != b["points"]


def test_near_identical_options_are_not_padded_to_three():
    h = nx.MultiDiGraph()
    for a, b, length in [
        ("origin", "shared", 80),
        ("shared", "a", 10),
        ("a", "destination", 10),
        ("shared", "b", 10),
        ("b", "destination", 10),
    ]:
        h.add_edge(a, b, cost=length, length=length)
    assert len(diverse_paths(h, 3)) == 1


def test_hard_restrictions_and_closures_apply_to_every_alternative():
    g = corridors()
    r = {
        "id": "closed",
        "lat": 38.985,
        "lon": -76.943,
        "source": "app",
        "hazard_type": "construction",
        "severity": 3,
        "path_closed": True,
    }
    result = plan(
        g,
        (38.985, -76.945),
        (38.985, -76.941),
        profile(),
        [r],
        grade_data={},
        max_alternatives=3,
    )
    assert len(result["alternatives"]) == 2
    assert all(not option["hazards"] for option in result["alternatives"])
    blocked = plan(
        corridors(True),
        (38.985, -76.945),
        (38.985, -76.941),
        profile(stairs="block"),
        grade_data={},
        max_alternatives=3,
    )
    assert blocked["alternatives"] == []
    assert blocked["fallback_route"]["blocked"]


def test_returning_to_single_route_preserves_primary_choice():
    g = corridors()
    start = (38.985, -76.945)
    end = (38.985, -76.941)
    single = plan(g, start, end, profile(), grade_data={}, max_alternatives=1)
    multiple = plan(g, start, end, profile(), grade_data={}, max_alternatives=3)
    assert single["profile_route"] == multiple["profile_route"]
    assert multiple["alternatives"][0]["points"] == single["profile_route"]["points"]
