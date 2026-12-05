"""Mobility routing profiles and private, local text-to-route matching."""
import re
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


_NEED_TERMS = {
    "stairs": ("stairs?", "steps?"),
    "steep_slope": ("steep", "slopes?", "hills?", "inclines?", "grades?", "ramps?"),
    "rough_surface": ("rough", "uneven", "bumpy", "gravel", "cobblestone", "potholes?", "muddy?"),
    "construction": ("construction", "detours?", "closed paths?", "obstructed", "blocked paths?"),
    "narrow_path": ("narrow", "tight spaces?", "wide paths?", "crowded walkways?"),
    "no_curb_cut": ("curb cuts?", "curb ramps?", "curbs?", "street crossings?"),
    "heavy_door": ("heavy doors?", "manual doors?", "door handles?"),
    "broken_elevator": ("elevators?", "lifts?"),
}

_PRESET_TERMS = {
    "power_wheelchair": ("power wheelchair", "powered wheelchair", "power chair", "electric wheelchair"),
    "manual_wheelchair": ("wheelchair", "wheel chair"),
    "crutches": ("crutches", "cane", "walker", "walking aid", "limited balance"),
    "stroller": ("stroller", "pushchair"),
    "low_vision": ("low vision", "blind", "visually impaired", "vision impairment"),
}


def recommend_profile(description):
    """Build a cautious, explainable route profile from mobility needs text.

    Matching happens locally; no diagnosis text leaves the NavAble server.
    """
    if not isinstance(description, str) or not description.strip():
        raise ValueError("Describe the route features that matter to you")
    if len(description) > 500:
        raise ValueError("Description must be 500 characters or fewer")

    text = re.sub(r"[^a-z0-9 ]+", " ", description.casefold())
    text = re.sub(r"\s+", " ", text).strip()
    selected = []
    for name, phrases in _PRESET_TERMS.items():
        if any(re.search(rf"\b{re.escape(phrase)}\b", text) for phrase in phrases):
            selected.append(name)
    if "power_wheelchair" in selected and "manual_wheelchair" in selected:
        selected.remove("manual_wheelchair")

    if selected:
        speed = min(PROFILE_SETTINGS[name]["speed"] for name in selected)
        multipliers = dict(_ZERO)
        for name in selected:
            for kind, value in PROFILE_SETTINGS[name]["multipliers"].items():
                current = multipliers[kind]
                multipliers[kind] = "block" if value == "block" or current == "block" else max(current, value)
    else:
        speed = 1.0
        multipliers = dict(_BASE)

    matched = []
    hard_avoids = []
    for kind, phrases in _NEED_TERMS.items():
        matched_terms = [phrase for phrase in phrases if re.search(rf"\b{phrase}\b", text)]
        if matched_terms:
            matched.append(kind)
            current = multipliers[kind]
            if current != "block":
                multipliers[kind] = max(current, 4)
            term_pattern = "(?:" + "|".join(matched_terms) + ")"
            if re.search(rf"\b(?:avoid|can t use|cannot use|unable to use|must avoid|do not use|don t use|no|without)\b.{{0,35}}\b{term_pattern}\b", text):
                multipliers[kind] = "block"
                hard_avoids.append(kind)

    if selected:
        for kind, value in multipliers.items():
            if value == "block" or isinstance(value, (int, float)) and value > 1:
                if kind not in matched:
                    matched.append(kind)

    fatigue_terms = ("fatigue", "tire easily", "limited stamina", "low stamina", "pain when walking", "slow pace")
    if any(term in text for term in fatigue_terms):
        speed = min(speed, 0.7)
        for kind in HAZARD_TYPES:
            if multipliers[kind] != "block":
                multipliers[kind] = max(multipliers[kind], 2)
        matched.append("slower pace / fatigue")

    profile_name = ", ".join(selected) if selected else "custom mobility needs"
    profile = custom_profile(multipliers, speed)
    if matched:
        readable = ", ".join(item.replace("_", " ") for item in matched)
        explanation = f"Matched {profile_name}; prioritizing routes that avoid {readable}. You can change the preferences and compare another route."
        if hard_avoids:
            blocked = ", ".join(item.replace("_", " ") for item in hard_avoids)
            explanation += f" Paths with {blocked} are treated as impassable based on your description."
    else:
        explanation = "I could not identify a route preference in that description, so I used a cautious general-access route. Try mentioning features such as stairs, steep slopes, or rough paths."
    return profile, {"profile": profile_name, "matched_needs": matched, "explanation": explanation}
