"""Reading and writing the JSON files that hold places and community hazard reports."""

import json
import logging
import os
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from threading import RLock

from backend import config

logger = logging.getLogger(__name__)

# Serializes read-modify-write cycles on the hazards file within this process.
HAZARDS_LOCK = RLock()


def read_json(path, default):
    """Return the parsed JSON at ``path``, or ``default`` if it is missing or invalid."""
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def is_active(hazard, now=None):
    """Return True unless the hazard has an ``expires_at`` time in the past.

    Reports with a missing or unparseable expiry never expire.
    """
    expires_at = hazard.get("expires_at")
    if not expires_at:
        return True
    try:
        expiry = datetime.fromisoformat(expires_at)
    except (ValueError, TypeError):
        return True
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=UTC)
    return expiry > (now or datetime.now(UTC))


def read_hazards():
    """Return every stored hazard report, including expired ones."""
    return read_json(config.HAZARDS_FILE, [])


def read_active_hazards():
    """Return stored hazard reports that have not expired."""
    return [hazard for hazard in read_hazards() if is_active(hazard)]


def read_places():
    return read_json(config.PLACES_FILE, [])


def write_hazards(items):
    """Replace the hazards file atomically so a crash never leaves partial JSON."""
    target = config.HAZARDS_FILE
    with HAZARDS_LOCK:
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=target.parent,
                prefix=target.name + ".",
                suffix=".tmp",
                delete=False,
            ) as handle:
                temporary = Path(handle.name)
                handle.write(json.dumps(items, indent=2, ensure_ascii=False, allow_nan=False))
                handle.write("\n")
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, target)
        finally:
            if temporary is not None and temporary.exists():
                temporary.unlink()


def add_hazard(item):
    with HAZARDS_LOCK:
        items = read_hazards()
        items.append(item)
        write_hazards(items)
    return item


def delete_hazard(hazard_id):
    """Remove a report and its photo. Return the deleted report, or None if absent."""
    with HAZARDS_LOCK:
        items = read_hazards()
        deleted = next((item for item in items if item.get("id") == hazard_id), None)
        if deleted is None:
            return None
        write_hazards([item for item in items if item.get("id") != hazard_id])
    _remove_photo(deleted.get("photo"))
    return deleted


def reset_hazards():
    """Restore the hazards file from the seed file and return the restored reports."""
    with HAZARDS_LOCK:
        items = read_json(config.HAZARDS_SEED_FILE, [])
        write_hazards(items)
    return items


def _remove_photo(relative_path):
    if not relative_path:
        return
    photo_root = config.PHOTOS_DIR.resolve()
    photo_path = (config.DATA_DIR / relative_path).resolve()
    # Only delete files that really live directly inside the photos folder.
    if photo_path.parent != photo_root or not photo_path.is_file():
        return
    try:
        photo_path.unlink()
    except OSError as error:
        logger.warning("Could not remove deleted report photo %s: %s", photo_path, error)
