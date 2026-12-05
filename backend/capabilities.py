"""User-controlled constraints; a diagnosis or device label is not a capability."""
import re
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field
from backend.profiles import PROFILE_SETTINGS, custom_profile, recommend_profile

class Capabilities(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    stairs: Literal['allow', 'avoid', 'block'] = 'allow'
    max_uphill_pct: float | None = Field(default=None, ge=0, le=100)
    max_downhill_pct: float | None = Field(default=None, ge=0, le=100)
    min_width_m: float | None = Field(default=None, gt=0, le=5)
    rough_surface: Literal['allow', 'avoid', 'block'] = 'allow'
    unknown_policy: Literal['warn', 'exclude'] = 'warn'


def profile_with_capabilities(profile, capabilities=None):
    result = {**profile, 'multipliers': dict(profile['multipliers'])}
    defaults = Capabilities(stairs='block' if profile['multipliers'].get('stairs') == 'block' else 'allow',
                            rough_surface='block' if profile['multipliers'].get('rough_surface') == 'block' else
                            'avoid' if profile['multipliers'].get('rough_surface', 0) else 'allow')
    caps = capabilities if isinstance(capabilities, Capabilities) else Capabilities(**capabilities) if capabilities is not None else defaults
    for kind in ('stairs', 'rough_surface'):
        value = getattr(caps, kind)
        result['multipliers'][kind] = {'allow': 0, 'avoid': 4, 'block': 'block'}[value]
    result['capabilities'] = caps.model_dump()
    return result


def interpret_capabilities(description, preset='walking'):
    """Local draft only. Explicit controls are the final authority; never guess grades."""
    interpreted, details = recommend_profile(description)
    base = PROFILE_SETTINGS[preset]
    merged = dict(base['multipliers'])
    for kind, value in interpreted['multipliers'].items():
        current = merged.get(kind, 0)
        merged[kind] = 'block' if current == 'block' or value == 'block' else max(current, value)
    profile = custom_profile(merged, base['speed'])
    caps = profile_with_capabilities(profile)['capabilities']
    text = description.lower().replace("can't", 'cannot')
    clauses = re.split(r'\b(?:but|however|and)\b|;|(?<!\d)\.(?!\d)', text)
    notes = []
    for clause in clauses:
        if re.search(r'\b(stairs?|steps?)\b', clause):
            if re.search(r'\b(cannot|unable|avoid|no)\b', clause): caps['stairs'] = 'block'
            elif re.search(r'\b(can|okay|ok|fine|allow)\b', clause): caps['stairs'] = 'allow'
        for direction in ('uphill', 'downhill'):
            if direction not in clause: continue
            match = re.search(r'(\d+(?:\.\d+)?)\s*(?:%|percent)', clause)
            if match:
                caps[f'max_{direction}_pct'] = min(float(match[1]), 100)
            elif re.search(r'\b(cannot|avoid|no|not)\b', clause):
                caps[f'max_{direction}_pct'] = 0
        if 'steep' in clause and not re.search(r'\d', clause):
            notes.append('“Steep” has no numeric limit yet. Describe a maximum uphill or downhill grade, for example “uphill under 5%,” if you know your limit.')
    caps = Capabilities(**caps)
    readable = []
    if caps.stairs != 'allow': readable.append('avoid stairs' if caps.stairs == 'avoid' else 'do not use stairs')
    else: readable.append('stairs are allowed')
    if caps.rough_surface != 'allow': readable.append('avoid rough surfaces' if caps.rough_surface == 'avoid' else 'do not use rough surfaces')
    for direction in ('uphill', 'downhill'):
        limit = getattr(caps, f'max_{direction}_pct')
        if limit is not None: readable.append(f'{direction} up to {limit:g}% estimated grade')
    for kind, value in profile['multipliers'].items():
        if value == 'block' and kind not in ('stairs','rough_surface'): readable.append('avoid ' + kind.replace('_',' '))
    if not details.get('matched_needs'): notes.append('No specific limitation was recognized. Describe what you can and cannot manage on a path.')
    return {'capabilities': caps.model_dump(), 'multipliers': profile_with_capabilities(profile, caps)['multipliers'],
            'explanation': 'Draft preferences from your description. Review and edit before finding a route.',
            'summary': '; '.join(readable).capitalize() + '.', 'notes': notes, 'interpreter': 'local'}
