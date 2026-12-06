"""Paths and tuning constants shared by the NavAble backend.

Distances are in meters and speeds in meters per second unless a name says otherwise.
"""

from pathlib import Path

# --- Paths -------------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
GRAPH_FILE = DATA_DIR / "umd_walk.graphml"
GRADE_FILE = DATA_DIR / "path_grades.json"
HAZARDS_FILE = DATA_DIR / "hazards.json"
HAZARDS_SEED_FILE = DATA_DIR / "hazards_seed.json"
# Hashed delete keys, one per report, so a reporter can remove their own report.
REPORT_KEYS_FILE = DATA_DIR / "report_keys.json"
PLACES_FILE = DATA_DIR / "places.json"
PHOTOS_DIR = DATA_DIR / "photos"
DASHBOARD_PAGE = ROOT / "web" / "index.html"

# --- Map download ------------------------------------------------------------------------

CAMPUS_CENTER = (38.9869, -76.9426)  # (lat, lon), McKeldin Mall area
CAMPUS_GRAPH_RADIUS_M = 1500

# --- Geometry ----------------------------------------------------------------------------

EARTH_RADIUS_M = 6_371_000

# --- Travel ------------------------------------------------------------------------------

WALKING_SPEED_MPS = 1.3

# --- Hazard association ------------------------------------------------------------------

# A community report further than this from every walking path is ignored by the
# reference router and logged, rather than being attached to a far-away edge.
HAZARD_SNAP_RADIUS_M = 40
# Candidate edges considered around a report before measuring exact distances.
HAZARD_SEARCH_BUFFER_M = 50
# The personalized planner only attaches reports this close to a path.
REPORT_MATCH_RADIUS_M = 15

# --- Route endpoints ---------------------------------------------------------------------

# Start/end points further than this from a mapped path are rejected.
MAX_ENDPOINT_SNAP_M = 80
# Start/end gaps larger than this produce an "unassessed approach" warning.
ENDPOINT_GAP_WARNING_M = 3

# --- Costs -------------------------------------------------------------------------------

# Equivalent travel meters added per unit of severity x profile multiplier.
HAZARD_COST_METERS = 40
# Cost assigned to an edge that is impassable for the profile but kept so that a
# blocked reference route can still be shown.
BLOCK_COST = 1e9

# --- Caches ------------------------------------------------------------------------------

ROUTE_NETWORK_CACHE_SIZE = 8

# --- Report validation -------------------------------------------------------------------

REPORT_SOURCES = ("app", "web", "plugin", "seed")
MAX_REPORT_EXPIRY_HOURS = 24 * 365
MAX_CLEAR_WIDTH_M = 5
