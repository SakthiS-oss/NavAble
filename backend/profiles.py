"""Mobility routing profiles. Tune costs in PROFILE_SETTINGS."""
from math import isfinite
HAZARD_TYPES = ("stairs", "steep_slope", "rough_surface", "construction", "narrow_path", "no_curb_cut", "heavy_door", "broken_elevator", "other")
HAZARD_MULTIPLIER = 40
_ZERO = {kind: 0 for kind in HAZARD_TYPES}
_BASE = {kind: 1 for kind in HAZARD_TYPES}
PROFILE_SETTINGS = {
    "walking": {"speed": 1.3, "multipliers": dict(_ZERO)},
    "manual_wheelchair": {"speed": 1.0, "multipliers": {**_BASE, "stairs": "block", "steep_slope": 5, "rough_surface": 4, "construction": 5, "narrow_path": 3, "no_curb_cut": "block", "heavy_door": 3, "broken_elevator": "block"}},
    "power_wheelchair": {"speed": 1.2, "multipliers": {**_BASE, "stairs": "block", "steep_slope": 3, "rough_surface": 2, "construction": 4, "narrow_path": 2, "no_curb_cut": "block", "heavy_door": 2, "broken_elevator": "block"}},
    "crutches": {"speed": 0.8, "multipliers": {**_BASE, "stairs": 1, "steep_slope": 4, "rough_surface": 4, "construction": 3, "narrow_path": 1, "no_curb_cut": 2, "heavy_door": 2, "broken_elevator": 1}},
    "stroller": {"speed": 1.1, "multipliers": {**_BASE, "stairs": "block", "steep_slope": 2, "rough_surface": 3, "construction": 4, "narrow_path": 2, "no_curb_cut": "block", "heavy_door": 2, "broken_elevator": 1}},
    "low_vision": {"speed": 1.0, "multipliers": {**_BASE, "stairs": 1.5, "steep_slope": 1, "rough_surface": 2, "construction": 4, "narrow_path": 2, "no_curb_cut": 1, "heavy_door": 1, "broken_elevator": 1}},
}

def custom_profile(multipliers, speed):
    if not isinstance(multipliers, dict) or not isinstance(speed, (int,float)) or not isfinite(speed) or speed <= 0:
        raise ValueError("multipliers must be an object and speed must be positive")
    values = dict(_ZERO)
    for kind, value in multipliers.items():
        if kind not in HAZARD_TYPES or not (value == "block" or isinstance(value, (int, float)) and not isinstance(value,bool) and isfinite(value) and value >= 0):
            raise ValueError(f"invalid multiplier for {kind}")
        values[kind] = value
    return {"speed": float(speed), "multipliers": values}
