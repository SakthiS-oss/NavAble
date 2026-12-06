"""Turn-by-turn instructions built from a planned path."""

import itertools
from dataclasses import dataclass, field

from backend.geo import bearing, distance_along_polyline, haversine

# Turns smaller than this are treated as following the path.
MIN_TURN_DEG = 25
# Turn wording thresholds: "Bear" < BEAR_LIMIT_DEG <= "Turn" < TURN_LIMIT_DEG <= "Sharp".
BEAR_LIMIT_DEG = 60
TURN_LIMIT_DEG = 120
# A turn after less than this distance is treated as geometry jitter, unless it is
# at least BEAR_LIMIT_DEG sharp.
MIN_LEG_BEFORE_TURN_M = 10
# Edges shorter than this are skipped entirely.
MIN_EDGE_LENGTH_M = 0.05


@dataclass(frozen=True)
class EdgeGeometry:
    """What guidance needs to know about one traversed edge."""

    length: float
    points: list  # [(lat, lon), ...] in travel order
    name: str | list | None = None


@dataclass
class RoutePath:
    """Internal description of a planned path, never sent to clients as-is."""

    nodes: list
    points: list  # [[lat, lon], ...] for the whole route
    edges: dict  # (u, v) -> EdgeGeometry, keyed in travel order
    coords: dict  # node -> (lat, lon)
    hazards: list = field(default_factory=list)  # snapped reports carrying an "_edge" key


def street_name(raw):
    """Return a speakable street name from an OSM name tag (which may be a list)."""
    if isinstance(raw, (tuple, list)):
        raw = raw[0] if raw else None
    return str(raw).replace("_", " ") if raw else None


def turn_parts(delta):
    """Classify a signed heading change in degrees (negative is left).

    Returns (strength, side): strength is "bear", "turn" or "sharp".
    """
    size = abs(delta)
    if size < BEAR_LIMIT_DEG:
        strength = "bear"
    elif size < TURN_LIMIT_DEG:
        strength = "turn"
    else:
        strength = "sharp"
    return strength, "left" if delta < 0 else "right"


def turn_instruction(delta):
    """Describe a signed heading change in degrees (negative is left)."""
    strength, side = turn_parts(delta)
    return f"{strength.title()} {side}"


# Besides the English "instruction", every step carries the same information as data
# ("maneuver" plus details) so clients can build the sentence in another language:
#   continue: street (or None)           turn: strength, side, street (or None)
#   hazard:   hazard_type, ahead_m       arrive: no details
def _step(instruction, distance_m, point, **extra):
    return {
        "instruction": instruction,
        "distance_m": round(distance_m, 1),
        "lat": point[0],
        "lon": point[1],
        **extra,
    }


def steps(path):
    """Return spoken-style steps for a RoutePath, ending with an arrival step."""
    if path is None or len(path.nodes) < 2 or len(path.points) < 2:
        return []

    hazards_by_edge = {}
    for hazard in path.hazards:
        edge = hazard.get("_edge")
        if edge:
            hazards_by_edge.setdefault(frozenset(edge[:2]), []).append(hazard)

    out = []
    since_last_step = 0.0
    last_bearing = None
    previous_name = None
    last_point = path.points[0]

    for u, v in itertools.pairwise(path.nodes):
        edge = path.edges.get((u, v))
        geometry = (edge.points if edge else None) or [last_point, path.coords[v]]
        straight_length = haversine(*geometry[0], *geometry[-1])
        edge_length = float(edge.length) if edge else straight_length
        if edge_length < MIN_EDGE_LENGTH_M:
            continue

        name = street_name(edge.name if edge else None)
        heading = bearing(geometry[0], geometry[-1])
        delta = 0 if last_bearing is None else (heading - last_bearing + 180) % 360 - 180

        # Bends along the same named street are merged; short, shallow wiggles are
        # ignored, but sharp turns are announced even right after the previous one.
        is_turn = (
            last_bearing is not None
            and abs(delta) >= MIN_TURN_DEG
            and (name != previous_name or not name or abs(delta) >= TURN_LIMIT_DEG)
            and (since_last_step >= MIN_LEG_BEFORE_TURN_M or abs(delta) >= BEAR_LIMIT_DEG)
        )
        if is_turn:
            strength, side = turn_parts(delta)
            onto = name if name and name != previous_name else None
            instruction = turn_instruction(delta)
            if onto:
                instruction += f" onto {onto}"
            out.append(
                _step(
                    instruction,
                    since_last_step,
                    last_point,
                    maneuver="turn",
                    strength=strength,
                    side=side,
                    street=onto,
                )
            )
            since_last_step = 0.0
        elif last_bearing is None:
            instruction = f"Continue on {name}" if name else "Continue straight"
            out.append(_step(instruction, 0, last_point, maneuver="continue", street=name))

        for hazard in hazards_by_edge.get(frozenset((u, v)), []):
            kind = hazard["hazard_type"].replace("_", " ").title()
            along = distance_along_polyline(hazard["lat"], hazard["lon"], geometry, edge_length)
            out.append(
                _step(
                    f"{kind} ahead in about {round(along)} m",
                    along,
                    (hazard["lat"], hazard["lon"]),
                    hazard_id=hazard["id"],
                    maneuver="hazard",
                    hazard_type=hazard["hazard_type"],
                    ahead_m=round(along),
                )
            )

        since_last_step += edge_length
        last_bearing = heading
        last_point = geometry[-1]
        previous_name = name

    out.append(_step("You have arrived", since_last_step, path.points[-1], maneuver="arrive"))
    return out
