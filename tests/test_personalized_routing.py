import unittest

import networkx as nx

from backend.capabilities import (
    Capabilities,
    interpret_capabilities,
    profile_with_capabilities,
)
from backend.graph import route as graph_route
from backend.graph import snap_hazards, steps
from backend.profiles import PROFILE_SETTINGS
from backend.routing import edge_decision, plan


def campus_graph(stairs=False):
    # Two real geometric alternatives in a synthetic unit-test network, never app data.
    g = nx.MultiGraph()
    for node, x, y in [
        (1, -76.945, 38.985),
        (2, -76.944, 38.985),
        (3, -76.9445, 38.986),
    ]:
        g.add_node(node, x=x, y=y)
    g.add_edge(
        1,
        2,
        key=0,
        highway="steps" if stairs else "footway",
        length=87,
        surface="asphalt",
        accessibility_assessed=True,
        max_uphill_pct=8,
        max_downhill_pct=0,
    )
    for u, v in [(1, 3), (3, 2)]:
        g.add_edge(
            u,
            v,
            key=0,
            highway="footway",
            length=120,
            surface="asphalt",
            accessibility_assessed=True,
            max_uphill_pct=0,
            max_downhill_pct=0,
        )
    return g


def profile(**kwargs):
    return profile_with_capabilities(
        PROFILE_SETTINGS["walking"], Capabilities(**kwargs)
    )


A = (38.985, -76.945)
B = (38.985, -76.944)


class PersonalizedTests(unittest.TestCase):
    def test_hazard_step_uses_its_projected_distance_along_synthetic_edge(self):
        # Tiny offline MultiGraph fixture: no OSM download or campus data access.
        g = nx.MultiGraph()
        lat = 38.985
        start_lon = -76.945
        end_lon = -76.944
        g.add_node(1, x=start_lon, y=lat)
        g.add_node(2, x=end_lon, y=lat)
        g.add_edge(1, 2, key=0, highway="footway", length=100, name="Test Walk")
        hazard = {
            "id": "mid-edge",
            "lat": lat,
            "lon": (start_lon + end_lon) / 2,
            "hazard_type": "stairs",
            "severity": 3,
        }
        snapped = snap_hazards(g, [hazard])
        result = graph_route(
            g,
            (lat, start_lon),
            (lat, end_lon),
            {"speed": 1.3, "multipliers": {}},
            snapped,
        )
        hazard_step = next(
            step for step in steps(result) if step.get("hazard_id") == "mid-edge"
        )
        self.assertAlmostEqual(hazard_step["distance_m"], 50, delta=2)
        self.assertIn("about 50 m", hazard_step["instruction"])

    def test_directional_slope(self):
        g = campus_graph()
        p = profile(max_downhill_pct=3)
        forward = plan(g, A, B, p, grade_data={})
        reverse = plan(g, B, A, p, grade_data={})
        self.assertLess(forward["profile_route"]["length_m"], 100)
        self.assertGreater(reverse["profile_route"]["length_m"], 200)
        self.assertFalse(reverse["profile_route"]["blocked"])

    def test_mapped_stairs_respect_individual_override(self):
        g = campus_graph(stairs=True)
        self.assertLess(
            plan(g, A, B, profile(stairs="allow"), grade_data={})["profile_route"][
                "length_m"
            ],
            100,
        )
        self.assertGreater(
            plan(g, A, B, profile(stairs="block"), grade_data={})["profile_route"][
                "length_m"
            ],
            200,
        )

    def test_new_pothole_only_changes_affected_person(self):
        g = campus_graph()
        report = {
            "id": "test-only",
            "lat": 38.985,
            "lon": -76.9445,
            "source": "app",
            "hazard_type": "rough_surface",
            "severity": 4,
        }
        tolerant = plan(
            g, A, B, profile(rough_surface="allow"), [report], grade_data={}
        )
        cautious = plan(
            g, A, B, profile(rough_surface="block"), [report], grade_data={}
        )
        self.assertLess(tolerant["profile_route"]["length_m"], 100)
        self.assertGreater(cautious["profile_route"]["length_m"], 200)
        self.assertEqual(cautious["hazards_avoided"][0]["id"], "test-only")

    def test_hard_constraint_never_returns_blocked_path(self):
        g = campus_graph(stairs=True)
        g.remove_node(3)
        result = plan(g, A, B, profile(stairs="block"), grade_data={})
        self.assertTrue(result["profile_route"]["blocked"])
        self.assertEqual(result["steps"], [])
        self.assertEqual(result["profile_route"]["points"], [])

    def test_unknown_policy_and_missing_grades(self):
        g = campus_graph()
        for _, _, data in g.edges(data=True):
            data.pop("accessibility_assessed")
            data.pop("max_uphill_pct")
            data.pop("max_downhill_pct")
        allowed = plan(g, A, B, profile(), grade_data={})
        self.assertGreater(allowed["profile_route"]["unknown_segments"], 0)
        excluded = plan(g, A, B, profile(unknown_policy="exclude"), grade_data={})
        self.assertTrue(excluded["profile_route"]["blocked"])

    def test_expired_and_seed_reports_not_live_barriers(self):
        g = campus_graph()
        r = {
            "id": "test-only",
            "lat": 38.985,
            "lon": -76.9445,
            "source": "app",
            "hazard_type": "rough_surface",
            "severity": 5,
            "expires_at": "2000-01-01T00:00:00Z",
        }
        self.assertLess(
            plan(g, A, B, profile(rough_surface="block"), [r], grade_data={})[
                "profile_route"
            ]["length_m"],
            100,
        )
        r.pop("expires_at")
        r["source"] = "seed"
        self.assertEqual(plan(g, A, B, profile(), [r], grade_data={})["hazards"], [])

    def test_snaps_to_path_interior_not_far_intersection(self):
        g = campus_graph()
        r = plan(g, (38.985, -76.9448), (38.985, -76.9442), profile(), grade_data={})
        self.assertGreater(r["profile_route"]["length_m"], 40)
        self.assertLess(r["profile_route"]["length_m"], 65)

    def test_width_report_and_global_closure(self):
        p = profile(min_width_m=0.9)
        _, reasons, _ = edge_decision(
            {"surface": "asphalt", "width": 1.2},
            {"max_uphill_pct": 0, "max_downhill_pct": 0},
            [{"hazard_type": "narrow_path", "clear_width_m": 0.6}],
            p,
        )
        self.assertTrue(any("width" in r for r in reasons))
        _, reasons, _ = edge_decision(
            {}, None, [{"hazard_type": "construction", "path_closed": True}], profile()
        )
        self.assertIn("Reported path closure", reasons)

    def test_positive_stairs_and_negative_downhill(self):
        result = interpret_capabilities(
            "I can walk on stairs but cannot go downhill or steep places"
        )
        self.assertEqual(result["capabilities"]["stairs"], "allow")
        self.assertEqual(result["capabilities"]["max_downhill_pct"], 0)
        self.assertTrue(result["notes"])

    def test_explicit_slope_percentage(self):
        result = interpret_capabilities("uphill under 5% and downhill under 3%")
        self.assertEqual(result["capabilities"]["max_uphill_pct"], 5)
        self.assertEqual(result["capabilities"]["max_downhill_pct"], 3)


if __name__ == "__main__":
    unittest.main()
