import io
import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend import api
from plugin import mcp_server

HEADERS = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
    "MCP-Protocol-Version": "2025-11-25",
}


def backend_urlopen(client):
    """Send the plugin's outgoing backend requests to the real API app in-process."""

    def urlopen(request, timeout=None):
        url = urlsplit(request.full_url)
        path = url.path + (f"?{url.query}" if url.query else "")
        response = client.request(
            request.get_method(), path, content=request.data, headers=dict(request.header_items())
        )
        if response.status_code >= 400:
            from urllib.error import HTTPError

            raise HTTPError(
                request.full_url, response.status_code, "error", {}, io.BytesIO(response.content)
            )
        return io.BytesIO(response.content)

    return urlopen


class PluginTests(unittest.TestCase):
    def setUp(self):
        self.plugin = TestClient(mcp_server.app)
        patcher = patch.object(mcp_server, "urlopen", backend_urlopen(TestClient(api.app)))
        patcher.start()
        self.addCleanup(patcher.stop)

    def call(self, name, arguments):
        response = self.plugin.post(
            "/mcp",
            headers=HEADERS,
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {"name": name, "arguments": arguments},
            },
        )
        result = response.json()["result"]
        self.assertFalse(result.get("isError"), result["content"][0]["text"])
        return json.loads(result["content"][0]["text"])

    def test_place_search_covers_the_whole_campus_directory(self):
        places = self.call("list_campus_places", {"query": "Allegany"})
        self.assertIn("Allegany Hall", [p["name"] for p in places])

    def test_routes_between_any_campus_places_by_name(self):
        result = self.call(
            "recommend_accessible_route",
            {
                "start": "Allegany Hall",
                "end": "South Campus Dining Hall",
                "profile": "manual_wheelchair",
                "mobility_needs": "I use a manual wheelchair and cannot use stairs.",
            },
        )
        self.assertFalse(result["accessible_route"]["blocked"])
        self.assertGreater(result["accessible_route"]["length_m"], 0)
        self.assertEqual(result["constraints"]["stairs"], "block")

    def test_unknown_places_are_still_rejected(self):
        with self.assertRaises(HTTPException):
            api.resolve("zzqx nowhere hall")
