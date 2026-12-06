"""Validate manual ChatGPT labels; retain original reports unless explicitly trusted."""

import argparse
import copy
import difflib
import json
import os
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from backend.profiles import HAZARD_TYPES

LABEL_FIELDS = ("hazard_type", "severity", "wheelchair_passable", "description")


def apply_labels(hazards, labels, *, trust_labels=False):
    """Validate the entire batch before cloning or changing any report."""
    if not isinstance(hazards, list) or any(not isinstance(h, dict) for h in hazards):
        raise ValueError("Hazards must be a JSON array of objects")
    if not isinstance(labels, list):
        raise TypeError("Labels must be a JSON array")
    ids = [h.get("id") for h in hazards]
    if any(not isinstance(i, str) or not i for i in ids) or len(set(ids)) != len(ids):
        raise ValueError("Hazard ids must be unique nonempty strings")
    seen = set()
    for i, row in enumerate(labels, 1):
        reason = None
        if not isinstance(row, dict):
            reason = "row must be an object"
        elif not isinstance(row.get("id"), str) or row["id"] not in ids:
            reason = "unknown hazard id"
        elif row["id"] in seen:
            reason = "duplicate label id"
        elif row.get("hazard_type") not in HAZARD_TYPES:
            reason = "unknown hazard_type"
        elif type(row.get("severity")) is not int or not 1 <= row["severity"] <= 5:
            reason = "severity must be an integer from 1 to 5"
        elif not isinstance(row.get("wheelchair_passable"), bool):
            reason = "wheelchair_passable must be boolean"
        elif not isinstance(row.get("description"), str):
            reason = "description must be a string"
        if reason:
            raise ValueError(f"Label {i}: {reason}; no reports changed")
        seen.add(row["id"])
    result = copy.deepcopy(hazards)
    by_id = {h["id"]: h for h in result}
    for row in labels:
        proposed = {key: row[key] for key in LABEL_FIELDS}
        hazard = by_id[row["id"]]
        if trust_labels:
            hazard.update(proposed)
            hazard.pop("suggested", None)
        else:
            # No guess changes the original severity, type, passability or description.
            hazard["suggested"] = proposed
    return result


def write_with_backup(path, original, updated):
    """Create a unique exact-byte backup, then atomically replace the local JSON.

    Run with the backend stopped: atomic replacement prevents partial JSON, but
    this standalone utility does not share the live server's report-write lock.
    """
    if path.read_bytes() != original:
        raise ValueError(
            "Hazards changed during review; retry with the backend stopped"
        )
    backup_dir = path.parent / "backups"
    backup_dir.mkdir(exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    with tempfile.NamedTemporaryFile(
        dir=backup_dir, prefix=f"{path.name}.{stamp}.", suffix=".bak", delete=False
    ) as backup:
        backup.write(original)
        backup.flush()
        os.fsync(backup.fileno())
        backup_path = Path(backup.name)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
            temp_path = Path(output.name)
            output.write(updated)
            output.flush()
            os.fsync(output.fileno())
        if path.read_bytes() != original:
            raise ValueError("Hazards changed during import; no reports replaced")
        os.replace(temp_path, path)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
    return backup_path


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("labels", type=Path)
    parser.add_argument("--hazards", type=Path, default=Path("data/hazards.json"))
    parser.add_argument(
        "--dry-run", action="store_true", help="Print a diff without writing"
    )
    parser.add_argument(
        "--trust-labels",
        action="store_true",
        help="Apply reviewed guesses to original fields",
    )
    args = parser.parse_args(argv)
    if args.labels.resolve() == args.hazards.resolve():
        parser.error("Labels and hazards must be different files")
    try:
        labels = json.loads(args.labels.read_text(encoding="utf-8"))
        original = args.hazards.read_bytes()
        hazards = json.loads(original)
        result = apply_labels(hazards, labels, trust_labels=args.trust_labels)
        if result == hazards:
            print("No changes; no backup needed")
            return
        updated = (json.dumps(result, indent=2, ensure_ascii=False) + "\n").encode(
            "utf-8"
        )
        if args.dry_run:
            print(
                "".join(
                    difflib.unified_diff(
                        original.decode("utf-8").splitlines(keepends=True),
                        updated.decode("utf-8").splitlines(keepends=True),
                        fromfile=str(args.hazards),
                        tofile=f"{args.hazards} (proposed)",
                    )
                ),
                end="",
            )
            print("Dry run: no files written")
            return
        backup = write_with_backup(args.hazards, original, updated)
    except (TypeError, ValueError, OSError) as exc:
        parser.error(str(exc))
    mode = (
        "Applied reviewed labels"
        if args.trust_labels
        else "Stored unapplied suggestions"
    )
    print(f"{mode} for {len(labels)} hazard(s). Backup: {backup}")


if __name__ == "__main__":
    main()
