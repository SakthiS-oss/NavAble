"""Prompt locally, check model access, and save the API key without printing it."""

import json
import os
import sys
from getpass import getpass
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from dotenv import set_key


def main():
    key = getpass("Paste your OpenAI API key (hidden): ").strip()
    if not key:
        sys.exit("No key entered. Nothing saved.")
    model = os.environ.get("OPENAI_VISION_MODEL", "gpt-4.1")
    request = Request(
        "https://api.openai.com/v1/models/" + quote(model, safe=""),
        headers={"Authorization": "Bearer " + key},
    )
    try:
        with urlopen(request, timeout=20) as response:
            result = json.load(response)
        if result.get("id") != model:
            sys.exit("Unexpected verification response. Nothing saved.")
    except HTTPError as error:
        sys.exit(
            f"OpenAI rejected the access check (HTTP {error.code}). Nothing saved. Check the key and model access in your API account."
        )
    except (URLError, TimeoutError, ValueError):
        sys.exit("Could not reach OpenAI to verify the key. Nothing saved.")
    path = Path(__file__).resolve().parents[1] / ".env"
    descriptor = os.open(path, os.O_CREAT | os.O_WRONLY, 0o600)
    os.close(descriptor)
    path.chmod(0o600)
    set_key(str(path), "OPENAI_API_KEY", key)
    print("Key verified and saved locally in .env. Restart the backend to enable it.")
    print("Model access is confirmed; an actual photo assessment still needs testing.")


if __name__ == "__main__":
    main()
