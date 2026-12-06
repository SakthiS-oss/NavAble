"""Indexed campus name search; no live geocoder needed for imported places."""

import json
import os
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

from pymongo import MongoClient
from pymongo.errors import PyMongoError

ROOT = Path(__file__).resolve().parents[1]


def normalize(value):
    value = (
        unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    )
    return " ".join(re.findall(r"[a-z0-9]+", value))


def prepare(place):
    names = {
        normalize(n) for n in [place["name"], *place.get("aliases", [])] if normalize(n)
    }
    prefixes = {
        token[:i]
        for name in names
        for token in name.split()
        for i in range(2, len(token) + 1)
    }
    return {
        **place,
        "_id": place["id"],
        "normalized_names": sorted(names),
        "prefixes": sorted(prefixes),
        "location": {"type": "Point", "coordinates": [place["lon"], place["lat"]]},
    }


@lru_cache(maxsize=4)
def client(uri, bulk=False):
    return MongoClient(
        uri,
        serverSelectionTimeoutMS=10000 if bulk else 2500,
        connectTimeoutMS=10000 if bulk else 2500,
        socketTimeoutMS=60000 if bulk else 1500,
    )


def collection(bulk=False):
    return client(os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017"), bulk)[
        os.environ.get("MONGODB_DATABASE", "navable")
    ]["campus_places"]


def public(place):
    return {
        k: v
        for k, v in place.items()
        if k
        in ("id", "name", "lat", "lon", "address", "source", "source_url", "category")
    }


@lru_cache(maxsize=2)
def snapshot(mtime):
    path = ROOT / "data" / "campus_places.json"
    raw = (
        json.loads(path.read_text())["places"]
        if path.exists()
        else json.loads((ROOT / "data" / "places.json").read_text())
    )
    return [prepare({**p, "id": p.get("id", "navable:" + p["name"])}) for p in raw]


def local_search(query, limit=8):
    normalized = normalize(query)
    tokens = [t for t in normalized.split() if len(t) >= 2]
    if not tokens:
        return []
    try:
        db = collection()
        # Exact aliases first, then an indexed multikey prefix lookup (no unanchored regex).
        exact = list(db.find({"normalized_names": normalized}).limit(limit))
        matches = exact + list(
            db.find(
                {
                    "prefixes": {"$all": tokens},
                    "_id": {"$nin": [p["_id"] for p in exact]},
                }
            )
            .sort("name", 1)
            .limit(limit)
        )
    except PyMongoError:
        # A checked-in real-data snapshot keeps campus search usable when Mongo is stopped.
        path = ROOT / "data" / "campus_places.json"
        docs = snapshot(path.stat().st_mtime_ns if path.exists() else 0)
        matches = sorted(
            [p for p in docs if set(tokens) <= set(p["prefixes"])],
            key=lambda p: (normalized not in p["normalized_names"], p["name"]),
        )
    result = []
    seen = set()
    for place in matches:
        key = (normalize(place["name"]), round(place["lat"], 4), round(place["lon"], 4))
        if key in seen:
            continue
        seen.add(key)
        result.append(public(place))
        if len(result) >= limit:
            break
    return result


def catalog():
    try:
        docs = list(
            collection()
            .find({}, {"prefixes": 0, "normalized_names": 0, "location": 0})
            .sort("name", 1)
            .limit(5000)
        )
        if docs:
            return [public(p) for p in docs]
    except PyMongoError:
        pass
    path = ROOT / "data" / "campus_places.json"
    return [
        public(p) for p in snapshot(path.stat().st_mtime_ns if path.exists() else 0)
    ]
