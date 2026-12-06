import io
import os
import unittest
from unittest.mock import patch

import httpx

from backend.voice import VoiceUnavailable, transcribe


class VoiceTests(unittest.TestCase):
    def test_key_and_size_required(self):
        with (
            patch.dict(os.environ, {}, clear=True),
            self.assertRaises(VoiceUnavailable),
        ):
            transcribe(io.BytesIO(b"audio"))
        with patch.dict(os.environ, {"OPENAI_API_KEY": "placeholder"}):
            for data in [b"", b"x" * (20 * 1024 * 1024 + 1)]:
                with self.assertRaises(ValueError):
                    transcribe(io.BytesIO(data))

    def test_transcript_preserves_non_english_input(self):
        with (
            patch.dict(os.environ, {"OPENAI_API_KEY": "placeholder"}),
            patch("backend.voice.httpx.Client") as client,
        ):
            response = client.return_value.__enter__.return_value.post.return_value
            response.json.return_value = {"text": "मैं व्हीलचेयर का उपयोग करता हूँ"}
            self.assertEqual(
                transcribe(io.BytesIO(b"audio"))["text"], "मैं व्हीलचेयर का उपयोग करता हूँ"
            )

    def test_provider_failure_does_not_fabricate_speech(self):
        with (
            patch.dict(os.environ, {"OPENAI_API_KEY": "placeholder"}),
            patch("backend.voice.httpx.Client") as client,
        ):
            client.return_value.__enter__.return_value.post.side_effect = (
                httpx.ConnectError("failure")
            )
            with self.assertRaises(VoiceUnavailable):
                transcribe(io.BytesIO(b"audio"))
