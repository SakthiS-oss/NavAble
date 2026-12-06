"""Validate ChatGPT's hazard labels and update matching JSON records."""

import argparse
import json
from pathlib import Path

from backend.profiles import HAZARD_TYPES


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("labels", type=Path)
    parser.add_argument("--hazards", type=Path, default=Path("data/hazards.json"))
    args = parser.parse_args()
    labels = json.loads(args.labels.read_text(encoding="utf-8"))
    hazards = json.loads(args.hazards.read_text(encoding="utf-8"))
    if not isinstance(labels, list):
        raise SystemExit("Labels must be a JSON array")
    by_id = {h.get("id"): h for h in hazards}
    rejected = []
    updated = 0
    for row in labels:
        reason = None
        if not isinstance(row, dict):
            reason = "row must be an object"
        elif row.get("id") not in by_id:
            reason = "unknown hazard id"
        elif row.get("hazard_type") not in HAZARD_TYPES:
            reason = "unknown hazard_type"
        elif not isinstance(row.get("severity"), int) or not 1 <= row["severity"] <= 5:
            reason = "severity must be an integer from 1 to 5"
        elif not isinstance(row.get("wheelchair_passable"), bool):
            reason = "wheelchair_passable must be boolean"
        elif not isinstance(row.get("description"), str):
            reason = "description must be a string"
        if reason:
            rejected.append((row, reason))
            continue
        h = by_id[row["id"]]
        for key in ("hazard_type", "severity", "wheelchair_passable", "description"):
            h[key] = row[key]
        updated += 1
    args.hazards.write_text(
        json.dumps(hazards, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"Updated {updated} hazard(s)")
    for row, reason in rejected:
        print(f"Rejected {row!r}: {reason}")


if __name__ == "__main__":
    main()
