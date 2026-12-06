// Shared labels and tuning values for the NavAble app.

import { t } from "./lib/i18n";

export const UMD_CENTER = { latitude: 38.9869, longitude: -76.9426 };

export const STORAGE_KEYS = {
  profile: "navable.mobilityProfile.v1",
  voice: "voice",
  vibration: "vibration",
  language: "voiceLanguage",
  slopeZero: "navable.slopeZero.v1",
  appearance: "navable.appearance.v1",
};

// Hazard types the backend accepts, with a MaterialCommunityIcons icon. Their readable
// names are translated: see hazardLabel().
export const HAZARD_TYPES = [
  { value: "stairs", icon: "stairs" },
  { value: "steep_slope", icon: "slope-uphill" },
  { value: "rough_surface", icon: "terrain" },
  { value: "construction", icon: "traffic-cone" },
  { value: "narrow_path", icon: "arrow-collapse-horizontal" },
  { value: "no_curb_cut", icon: "wheelchair-accessibility" },
  { value: "heavy_door", icon: "door" },
  { value: "broken_elevator", icon: "elevator" },
  { value: "other", icon: "alert-circle-outline" },
];

const HAZARD_VALUES = new Set(HAZARD_TYPES.map(({ value }) => value));

export function hazardLabel(type) {
  return t(HAZARD_VALUES.has(type) ? `hazard.${type}` : "hazard.unknown");
}

// Every profile the app can load; names are translated by profileLabel().
export const PROFILES = [
  "walking",
  "manual_wheelchair",
  "power_wheelchair",
  "crutches",
  "cane_or_walker",
  "stroller",
  "low_vision",
];

export function profileLabel(profile) {
  return t(`profile.${profile}`);
}

// One-tap profiles in Settings. Power wheelchair is no longer offered as a preset, but
// stays in PROFILES above so a profile saved with it still loads.
export const PROFILE_PRESETS = [
  {
    profile: "manual_wheelchair",
    icon: "wheelchair-accessibility",
    description:
      "I use a manual wheelchair. Avoid stairs, steep slopes, rough surfaces, missing curb cuts, broken elevators, and narrow paths.",
  },
  {
    profile: "crutches",
    icon: "walk",
    description:
      "I use crutches. Stairs are possible but slow. Avoid steep slopes, rough surfaces, construction, and heavy doors.",
  },
  {
    profile: "cane_or_walker",
    icon: "human-cane",
    description:
      "I use a cane or walker. Avoid stairs, steep slopes, rough surfaces, missing curb cuts, and heavy doors.",
  },
  {
    profile: "low_vision",
    icon: "eye-off-outline",
    description:
      "I have low vision. Avoid construction, narrow paths, rough surfaces, and stairs where possible.",
  },
  {
    profile: "stroller",
    icon: "baby-carriage",
    description:
      "I push a stroller. Avoid stairs, missing curb cuts, steep slopes, rough surfaces, narrow paths, and construction.",
  },
];

export const REPORT_EXPIRY_OPTIONS = [
  { hours: null, key: "expiry.none" },
  { hours: 1, key: "expiry.1" },
  { hours: 24, key: "expiry.24" },
  { hours: 168, key: "expiry.168" },
];

export const MAX_CLEAR_WIDTH_M = 5;

// Navigation
export const MAX_FIX_ACCURACY_M = 35; // Coarser fixes pause turn guidance.
export const STALE_FIX_MS = 30000; // Older fixes are not used for guidance.
export const BACKWARD_TOLERANCE_M = 20; // Moving back this far triggers a direction hint.
export const HAZARD_POLL_MS = 5000;

// Ramp slope guidance: 1:12 is the usual maximum for an accessible ramp.
export const MAX_RAMP_SLOPE_PCT = 100 / 12;
export const GENTLE_SLOPE_PCT = 5;

// Walking-scale camera that follows the traveler. Every field is given so the map
// never inherits a bad camera: iOS ignores `zoom` and uses `altitude` (meters).
export function followCamera({ latitude, longitude }) {
  return { center: { latitude, longitude }, altitude: 350, zoom: 18, pitch: 0, heading: 0 };
}
