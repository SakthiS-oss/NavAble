"""Save a verified MongoDB connection locally without displaying credentials."""

import os
import sys
from getpass import getpass
from pathlib import Path

from dotenv import set_key
from pymongo import MongoClient
from pymongo.errors import PyMongoError


def main():
    uri = getpass(
        "Paste MongoDB connection string, with your new password (hidden): "
    ).strip()
    if not uri.startswith(("mongodb://", "mongodb+srv://")) or "<" in uri or ">" in uri:
        sys.exit(
            "Enter the complete MongoDB URI and replace its password placeholder. Nothing saved."
        )
    try:
        with MongoClient(
            uri, serverSelectionTimeoutMS=10000, connectTimeoutMS=10000
        ) as client:
            client.admin.command("ping")
    except (PyMongoError, ValueError):
        sys.exit(
            "Connection failed. Check the password, Atlas IP access list, and cluster status. Nothing saved."
        )
    path = Path(__file__).resolve().parents[1] / ".env"
    descriptor = os.open(path, os.O_CREAT | os.O_WRONLY, 0o600)
    os.close(descriptor)
    path.chmod(0o600)
    set_key(str(path), "MONGODB_URI", uri)
    set_key(str(path), "MONGODB_DATABASE", "navable")
    print(
        "MongoDB connection verified and saved locally. Existing OpenAI settings preserved."
    )
    print("Next: .venv/bin/python scripts/import_campus_places.py")


if __name__ == "__main__":
    main()
