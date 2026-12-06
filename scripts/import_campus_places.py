"""Import actual named OSM features, retaining source identity and attribution."""

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dotenv import load_dotenv

from backend.campus_places import ROOT, collection, prepare

BBOX = (38.975, -76.959, 39.008, -76.925)


def download():
    query = (
        '[out:json][timeout:60];nwr["name"]('
        + ",".join(map(str, BBOX))
        + ");out center tags;"
    )
    for endpoint in [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
    ]:
        try:
            request = Request(
                endpoint + "?" + urlencode({"data": query}),
                headers={"User-Agent": "NavAble campus place importer"},
            )
            with urlopen(request, timeout=90) as response:
                payload = json.load(response)
            if payload.get("remark"):
                raise RuntimeError("Overpass returned an incomplete response")
            return payload, endpoint
        except Exception:  # noqa: BLE001, S110 - retain alternate download-source fallback.
            pass
    # Small bounded map extracts provide a reproducible fallback when Overpass is unavailable.
    elements = {}
    south, west, north, east = BBOX
    midlat = (south + north) / 2
    midlon = (west + east) / 2
    for left, bottom, right, top in [
        (west, south, midlon, midlat),
        (midlon, south, east, midlat),
        (west, midlat, midlon, north),
        (midlon, midlat, east, north),
    ]:
        url = "https://api.openstreetmap.org/api/0.6/map.json?" + urlencode(
            {"bbox": f"{left},{bottom},{right},{top}"}
        )
        with urlopen(
            Request(url, headers={"User-Agent": "NavAble campus directory importer"}),
            timeout=60,
        ) as response:
            tile = json.load(response)
        elements.update({(e["type"], e["id"]): e for e in tile["elements"]})
    from shapely.geometry import LineString, Polygon

    named = []
    for feature in elements.values():
        if not feature.get("tags", {}).get("name"):
            continue
        center = None
        if feature["type"] == "node":
            center = {"lat": feature["lat"], "lon": feature["lon"]}
        elif feature["type"] == "way":
            coords = [
                (elements[("node", n)]["lon"], elements[("node", n)]["lat"])
                for n in feature["nodes"]
                if ("node", n) in elements
            ]
            if len(coords) != len(feature["nodes"]) or len(coords) < 2:
                continue
            shape = (
                Polygon(coords)
                if len(coords) > 3 and coords[0] == coords[-1]
                else LineString(coords)
            )
            point = (
                shape.representative_point()
                if shape.geom_type == "Polygon"
                else shape.interpolate(0.5, normalized=True)
            )
            center = {"lat": point.y, "lon": point.x}
        # Incomplete relation geometry is not guessed.
        if center and south <= center["lat"] <= north and west <= center["lon"] <= east:
            named.append({**feature, "center": center})
    return {"elements": named}, "https://api.openstreetmap.org/api/0.6/map.json"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--from-file")
    parser.add_argument("--download-only", action="store_true")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env")
    path = ROOT / "data" / "campus_places.json"
    if args.from_file:
        payload = json.loads(Path(args.from_file).read_text())
    else:
        raw, endpoint = download()
        places = []
        for feature in raw["elements"]:
            tags = feature.get("tags", {})
            center = feature.get("center", feature)
            if "lat" not in center or "lon" not in center:
                continue
            aliases = []
            for key in ("alt_name", "short_name", "official_name", "ref"):
                aliases.extend(tags.get(key, "").split(";"))
            places.append(
                {
                    "id": f"osm:{feature['type']}:{feature['id']}",
                    "name": tags["name"],
                    "aliases": [a for a in aliases if a],
                    "lat": center["lat"],
                    "lon": center["lon"],
                    "address": ", ".join(
                        tags[k]
                        for k in ("addr:housenumber", "addr:street", "addr:city")
                        if tags.get(k)
                    ),
                    "category": next(
                        (
                            tags[k]
                            for k in (
                                "amenity",
                                "building",
                                "leisure",
                                "shop",
                                "highway",
                                "place",
                            )
                            if k in tags
                        ),
                        "named_feature",
                    ),
                    "source": "OpenStreetMap",
                    "source_url": f"https://www.openstreetmap.org/{feature['type']}/{feature['id']}",
                }
            )
        # Keep existing project destination coordinates as separate, attributed records.
        for place in json.loads((ROOT / "data" / "places.json").read_text()):
            places.append(
                {
                    **place,
                    "id": "navable:" + place["name"],
                    "aliases": [],
                    "source": "NavAble saved destinations",
                    "category": "saved_destination",
                }
            )
        payload = {
            "metadata": {
                "downloaded_at": datetime.now(UTC).isoformat(),
                "bbox": list(BBOX),
                "endpoint": endpoint,
                "license": "OpenStreetMap ODbL 1.0; © OpenStreetMap contributors",
                "coverage": "Named features in campus-area bounding box; not a complete official campus directory. Building centers are not verified entrances.",
            },
            "places": places,
        }
    docs = [prepare(p) for p in payload["places"]]
    if not docs:
        raise RuntimeError("No places found; refusing to replace catalog")
    if not args.from_file:
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    if args.download_only:
        print(
            f"Downloaded {len(docs)} named campus-area places to {path}. MongoDB import pending connection setup."
        )
        return
    db = collection(bulk=True)
    db.create_index("normalized_names")
    db.create_index("prefixes")
    db.create_index([("location", "2dsphere")])
    from pymongo import ReplaceOne

    db.bulk_write(
        [ReplaceOne({"_id": p["_id"]}, p, upsert=True) for p in docs], ordered=False
    )
    # Only this import owns OSM and saved-destination records; preserve future manual records.
    db.delete_many(
        {
            "source": {"$in": ["OpenStreetMap", "NavAble saved destinations"]},
            "_id": {"$nin": [p["_id"] for p in docs]},
        }
    )
    db.database["place_imports"].replace_one(
        {"_id": "campus"}, payload["metadata"], upsert=True
    )
    if not args.from_file:
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print(
        f"Imported {len(docs)} named places into {db.database.name}.{db.name}. Catalog: {path}"
    )


if __name__ == "__main__":
    main()
