import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import api


class ApiErrorTests(unittest.TestCase):
    def test_unexpected_errors_return_a_plain_message_without_internals(self):
        client = TestClient(api.app, raise_server_exceptions=False)
        with (
            patch.object(api.storage, "read_active_hazards", side_effect=RuntimeError("db secret")),
            self.assertLogs(api.logger, level="ERROR"),
        ):
            response = client.get("/hazards")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json(), {"detail": api.GENERIC_FAILURE})
        self.assertNotIn("secret", response.text)

    def test_routing_failures_do_not_expose_the_cause(self):
        client = TestClient(api.app, raise_server_exceptions=False)
        with (
            patch.object(api, "compare", side_effect=RuntimeError("graph file path")),
            self.assertLogs(api.logger, level="ERROR"),
        ):
            response = client.get("/route", params={"start": "38.98,-76.94", "end": "38.99,-76.94"})
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("graph file path", response.text)
