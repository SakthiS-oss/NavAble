"""Explicit place searches via Photon, with bounded caching and request rate."""

import json
import os
from collections import OrderedDict
from threading import Lock
from time import monotonic
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from backend.campus_places import local_search

_CACHE = OrderedDict()
_LOCK = Lock()
_LAST_REQUEST = 0.0


class SearchRateLimited(Exception):
    pass


def search_places(query):
    global _LAST_REQUEST
    query = query.strip()
    local = local_search(query)
    if local:
        return local
    key = query.casefold()
    # Protect only the cache and rate-limit bookkeeping. Never hold this lock
    # across the upstream request: a slow geocoder must not block other searches.
    with _LOCK:
        cached = _CACHE.get(key)
        if cached and monotonic() - cached[0] < 3600:
            _CACHE.move_to_end(key)
            return cached[1]
        if monotonic() - _LAST_REQUEST < 1:
            raise SearchRateLimited("Please wait a second before searching again.")
        _LAST_REQUEST = monotonic()
    params = urlencode(
        {
            "q": query,
            "lat": 38.9869,
            "lon": -76.9426,
            "limit": 8,
            "location_bias_scale": 0.1,
        }
    )
    endpoint = os.environ.get("PHOTON_SEARCH_URL", "https://photon.komoot.io/api/")
    request = Request(
        f"{endpoint}?{params}",
        headers={"User-Agent": "NavAble/1.0 (campus navigation prototype)"},
    )
    with urlopen(request, timeout=8) as response:
        data = json.load(response)
        results = []
        seen = set()
        for feature in data.get("features", []):
            props = feature.get("properties", {})
            coords = feature.get("geometry", {}).get("coordinates", [])
            if len(coords) != 2:
                continue
            lon, lat = map(float, coords)
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            address = ", ".join(
                str(props[k])
                for k in ("housenumber", "street", "city", "state")
                if props.get(k)
            )
            ident = f"{props.get('osm_type', '')}{props.get('osm_id', '')}:{lat},{lon}"
            if ident in seen:
                continue
            seen.add(ident)
            results.append(
                {
                    "id": ident,
                    "name": props.get("name") or address or query,
                    "address": address,
                    "lat": lat,
                    "lon": lon,
                }
            )
    with _LOCK:
        _CACHE[key] = (monotonic(), results)
        while len(_CACHE) > 128:
            _CACHE.popitem(last=False)
    return results
