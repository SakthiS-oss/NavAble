"""Regenerate the mobile's baseline route previews for all saved place/profile pairs."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.graph import load_graph
from backend.profiles import PROFILE_SETTINGS
from backend.routing import plan


def main() -> None:
    places = json.loads((ROOT / "data" / "places.json").read_text(encoding="utf-8"))
    graph = load_graph()

    # The file is a static preview only, so community reports are left out.
    routes = {}
    for start in places:
        for end in places:
            for profile_name, profile in PROFILE_SETTINGS.items():
                result = plan(
                    graph,
                    (float(start["lat"]), float(start["lon"])),
                    (float(end["lat"]), float(end["lon"])),
                    profile,
                    reports=[],
                    max_alternatives=3,
                )
                key = json.dumps(
                    [start["name"], end["name"], profile_name],
                    separators=(",", ":"),
                )
                routes[key] = result

    output = ROOT / "mobile" / "precomputed_routes.json"
    output.write_text(
        json.dumps(routes, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Wrote {len(routes)} baseline routes to {output.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
