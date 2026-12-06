"""Transient speech transcription. Audio is forwarded, never saved by NavAble."""

import os

import httpx


class VoiceUnavailable(RuntimeError):
    pass


def transcribe(file, filename="speech.m4a"):
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        raise VoiceUnavailable(
            "Voice input needs the backend OpenAI key. You can still type."
        )
    audio = file.read(20 * 1024 * 1024 + 1)
    if not audio or len(audio) > 20 * 1024 * 1024:
        raise ValueError("Record a non-empty clip smaller than 20 MB.")
    extension = filename.rsplit(".", 1)[-1].lower()
    if extension not in ("m4a", "mp4", "wav", "webm", "mp3", "ogg"):
        raise ValueError("Unsupported recording format.")
    try:
        with httpx.Client(timeout=90) as client:
            response = client.post(
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": "Bearer " + key},
                files={"file": ("speech." + extension, audio)},
                data={
                    "model": os.environ.get(
                        "OPENAI_TRANSCRIBE_MODEL", "gpt-transcribe"
                    ),
                    "response_format": "json",
                    "prompt": "Transcribe speech in its original language. University of Maryland campus place names include McKeldin Library, McKeldin Mall, Talbot Hall, Stamp Student Union, Iribe Center, Hornbake Library, Eppley Recreation Center, South Campus Dining Hall, Yahentamitsi Dining Hall, Memorial Chapel, and Van Munching Hall.",
                },
            )
        response.raise_for_status()
        text = response.json().get("text", "").strip()
        if not text:
            raise ValueError("No speech was recognized. Please try again.")
        return {"text": text[:2000]}
    except (httpx.HTTPError, ValueError) as error:
        raise VoiceUnavailable(
            "Speech could not be transcribed. Retry or use the text box."
        ) from error
