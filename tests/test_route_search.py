import io
import json
import unittest
from unittest.mock import patch

import networkx as nx
from fastapi import HTTPException

from backend import search
from backend.app import get_route, place_search


class RouteSearchTests(unittest.TestCase):
    def setUp(self):
        graph = nx.MultiGraph()
        graph.add_node(1, x=-76.94512, y=38.98596)
        graph.add_node(2, x=-76.94469, y=38.98819)
        graph.add_edge(1, 2, key=0, highway="footway", length=260)
        for target, value in [
            ("backend.app.load_graph", graph),
            ("backend.graph._read_hazards", []),
            ("backend.routing.grades", ({}, {"status": "test_fixture"})),
        ]:
            patcher = patch(target, return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_coordinate_origin_matches_saved_origin(self):
        named = get_route(
            "McKeldin Library", "Stamp Student Union", "manual_wheelchair"
        )
        gps = get_route("38.98596,-76.94512", "38.98819,-76.94469", "manual_wheelchair")
        self.assertTrue(gps["profile_route"]["points"])
        self.assertEqual(
            named["profile_route"]["points"], gps["profile_route"]["points"]
        )

    def test_outside_map_is_rejected_for_either_endpoint(self):
        for start, end in [
            ("40.7128,-74.0060", "Stamp Student Union"),
            ("McKeldin Library", "40.7128,-74.0060"),
        ]:
            with self.assertRaises(HTTPException) as caught:
                get_route(start, end, "walking")
            self.assertEqual(caught.exception.status_code, 400)
            self.assertIn("outside the supported", caught.exception.detail)

    def test_search_coordinates_and_cache(self):
        search._CACHE.clear()
        search._LAST_REQUEST = 0
        payload = {
            "features": [
                {
                    "properties": {
                        "name": "New Building",
                        "osm_id": 123,
                        "osm_type": "W",
                    },
                    "geometry": {"coordinates": [-76.94469, 38.98819]},
                }
            ]
        }
        with (
            patch("backend.search.local_search", return_value=[]),
            patch(
                "backend.search.urlopen",
                return_value=io.BytesIO(json.dumps(payload).encode()),
            ) as request,
        ):
            result = place_search("New Building")
            self.assertEqual(result, place_search("new building"))
            request.assert_called_once()
        self.assertEqual(result[0]["lat"], 38.98819)
        self.assertEqual(result[0]["lon"], -76.94469)

    def test_duplicate_osm_results_are_removed(self):
        search._CACHE.clear()
        search._LAST_REQUEST = 0
        feature = {
            "properties": {
                "name": "McKeldin Mall",
                "osm_type": "W",
                "osm_id": 66574557,
            },
            "geometry": {"coordinates": [-76.9418577, 38.9859938]},
        }
        with (
            patch("backend.search.local_search", return_value=[]),
            patch(
                "backend.search.urlopen",
                return_value=io.BytesIO(
                    json.dumps({"features": [feature, feature]}).encode()
                ),
            ),
        ):
            result = place_search("McKeldin Mall")
        self.assertEqual(len(result), 1)

    def test_upstream_timeout_is_actionable(self):
        with patch("backend.app.search_places", side_effect=TimeoutError):
            with self.assertRaises(HTTPException) as caught:
                place_search("Tawes Hall")
            self.assertEqual(caught.exception.status_code, 502)
            self.assertIn("Try again", caught.exception.detail)


if __name__ == "__main__":
    unittest.main()
