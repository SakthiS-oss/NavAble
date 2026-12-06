// Shared labels and tuning values for the NavAble app.

export const UMD_CENTER = { latitude: 38.9869, longitude: -76.9426 };

export const STORAGE_KEYS = {
  profile: "navable.mobilityProfile.v1",
  voice: "voice",
  vibration: "vibration",
  language: "voiceLanguage",
  slopeZero: "navable.slopeZero.v1",
  appearance: "navable.appearance.v1",
};

// Hazard types the backend accepts, with a readable label and a MaterialCommunityIcons icon.
export const HAZARD_TYPES = [
  { value: "stairs", label: "Stairs", icon: "stairs" },
  { value: "steep_slope", label: "Steep slope", icon: "slope-uphill" },
  { value: "rough_surface", label: "Rough surface", icon: "terrain" },
  { value: "construction", label: "Construction", icon: "traffic-cone" },
  { value: "narrow_path", label: "Narrow path", icon: "arrow-collapse-horizontal" },
  { value: "no_curb_cut", label: "No curb cut", icon: "wheelchair-accessibility" },
  { value: "heavy_door", label: "Heavy door", icon: "door" },
  { value: "broken_elevator", label: "Broken elevator", icon: "elevator" },
  { value: "other", label: "Other barrier", icon: "alert-circle-outline" },
];

const HAZARD_LABELS = Object.fromEntries(HAZARD_TYPES.map(({ value, label }) => [value, label]));

export function hazardLabel(type) {
  return HAZARD_LABELS[type] || "Barrier";
}

export const PROFILE_LABELS = {
  walking: "Walking",
  manual_wheelchair: "Manual wheelchair",
  power_wheelchair: "Power wheelchair",
  crutches: "Crutches",
  stroller: "Stroller",
  low_vision: "Low vision",
};

export const PROFILE_PRESETS = [
  {
    profile: "manual_wheelchair",
    description:
      "I use a manual wheelchair. Avoid stairs, steep slopes, rough surfaces, missing curb cuts, broken elevators, and narrow paths.",
  },
  {
    profile: "power_wheelchair",
    description:
      "I use a power wheelchair. Avoid stairs, steep slopes, rough surfaces, missing curb cuts, broken elevators, and narrow paths.",
  },
];

// Presets shown but not yet available.
export const UPCOMING_PRESETS = ["Crutches", "Cane or walker", "Low vision", "Stroller"];

export const REPORT_EXPIRY_OPTIONS = [
  { hours: null, label: "No expiry" },
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "1 day" },
  { hours: 168, label: "1 week" },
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

// Tracking status shown while GPS guidance is working normally (no banner needed).
export const FOLLOWING_MESSAGE = "Following your position on the route";

// Walking-scale camera that follows the traveler. Every field is given so the map
// never inherits a bad camera: iOS ignores `zoom` and uses `altitude` (meters).
export function followCamera({ latitude, longitude }) {
  return { center: { latitude, longitude }, altitude: 350, zoom: 18, pitch: 0, heading: 0 };
}
