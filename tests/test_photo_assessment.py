import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from backend import app as api
from backend import photo_assessment as photo


def image_bytes():
    stream = io.BytesIO()
    Image.new("RGB", (20, 20), "white").save(stream, "PNG")
    return stream.getvalue()


class PhotoTests(unittest.TestCase):
    def test_missing_key_does_not_invent_assessment(self):
        with (
            patch.dict(os.environ, {}, clear=True),
            self.assertRaises(photo.AssessmentUnavailable),
        ):
            photo.assess(io.BytesIO(image_bytes()))

    def test_prediction_requires_matching_photo(self):
        result = {
            "is_barrier": True,
            "hazard_type": "rough_surface",
            "severity": 3,
            "evidence": "Visible surface discontinuity",
            "confidence": "low",
            "uncertainties": ["Depth unknown"],
        }
        response = {
            "status": "completed",
            "output": [
                {
                    "type": "message",
                    "content": [{"type": "output_text", "text": json.dumps(result)}],
                }
            ],
        }
        raw = image_bytes()
        with (
            patch.dict(os.environ, {"OPENAI_API_KEY": "test-placeholder"}),
            patch.object(
                photo, "urlopen", return_value=io.BytesIO(json.dumps(response).encode())
            ),
        ):
            prediction = photo.assess(io.BytesIO(raw))
        _, digest = photo.normalized_photo(io.BytesIO(raw))
        self.assertEqual(
            photo.lookup(prediction["assessment_id"], digest)["status"],
            "unverified_ai_suggestion",
        )
        with self.assertRaises(ValueError):
            photo.lookup(prediction["assessment_id"], "different")

    def test_invalid_image_and_incomplete_response(self):
        with self.assertRaises(ValueError):
            photo.normalized_photo(io.BytesIO(b"not a photo"))
        with (
            patch.dict(os.environ, {"OPENAI_API_KEY": "test-placeholder"}),
            patch.object(
                photo, "urlopen", return_value=io.BytesIO(b'{"status":"incomplete"}')
            ),
            self.assertRaises(photo.AssessmentUnavailable),
        ):
            photo.assess(io.BytesIO(image_bytes()))

    def test_manual_report_without_key_and_seed_exclusion(self):
        with (
            tempfile.TemporaryDirectory() as temp,
            patch.object(api, "HAZARDS", Path(temp) / "hazards.json"),
        ):
            client = TestClient(api.app)
            body = {
                "lat": 38.985,
                "lon": -76.9445,
                "hazard_type": "rough_surface",
                "severity": 3,
                "wheelchair_passable": False,
                "clear_width_m": 0.7,
            }
            result = client.post("/report", data=body)
            self.assertEqual(result.status_code, 200)
            self.assertIsNone(result.json()["assessment"])
            self.assertEqual(result.json()["verification"], "community_report")
            client.post("/report", data={**body, "source": "seed"})
            self.assertEqual(len(client.get("/hazards").json()), 1)
            self.assertEqual(
                client.post(
                    "/report", data={**body, "expires_in_hours": "nan"}
                ).status_code,
                400,
            )


if __name__ == "__main__":
    unittest.main()
