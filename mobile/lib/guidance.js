// Turn-by-turn guidance from GPS fixes. Kept free of imports so Node tests can load it directly.

const METERS_PER_DEGREE = 111320;
// Further than this from the route line counts as off route.
export const OFF_ROUTE_M = 30;
// Within this distance of a step, its instruction is given as "now".
const AT_STEP_M = 8;
// Arrival also requires being this close to the route line.
const ARRIVAL_GAP_M = 25;
// Distances are spoken rounded to this many meters.
const ROUNDING_M = 5;
// Announcement buckets: the same step is announced again when the bucket changes.
const NEAR_M = 35;
const APPROACHING_M = 100;
// Hazards are announced once at 30 m and once at 10 m along the route.
const HAZARD_FAR_M = 30;
const HAZARD_NEAR_M = 10;
// Allow a hazard just passed (GPS jitter) to still be announced.
const HAZARD_BEHIND_TOLERANCE_M = 3;

const toRadians = (degrees) => (degrees * Math.PI) / 180;

function distance(a, b) {
  const dx = (a.longitude - b.longitude) * METERS_PER_DEGREE * Math.cos(toRadians(a.latitude));
  const dy = (a.latitude - b.latitude) * METERS_PER_DEGREE;
  return Math.hypot(dx, dy);
}

function toPoints(route) {
  return (route?.profile_route?.points || []).map(([latitude, longitude]) => ({
    latitude,
    longitude,
  }));
}

function roundedMeters(meters) {
  return Math.max(ROUNDING_M, Math.round(meters / ROUNDING_M) * ROUNDING_M);
}

function speakable(instruction) {
  return String(instruction || "Continue straight").replaceAll("_", " ");
}

// Project a point onto a polyline. Returns meters along the line and meters away from it.
export function project(points, point) {
  let best = Infinity;
  let progress = 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const cos = Math.cos(toRadians(a.latitude));
    const dx = (b.longitude - a.longitude) * cos;
    const dy = b.latitude - a.latitude;
    const along =
      ((point.longitude - a.longitude) * cos * dx + (point.latitude - a.latitude) * dy) /
      (dx * dx + dy * dy || 1);
    const t = Math.max(0, Math.min(1, along));
    const nearest = {
      latitude: a.latitude + t * (b.latitude - a.latitude),
      longitude: a.longitude + t * (b.longitude - a.longitude),
    };
    const length = distance(a, b);
    const gap = distance(nearest, point);
    if (gap < best) {
      best = gap;
      progress = total + t * length;
    }
    total += length;
  }
  return { progress, gap: best };
}

export function guidance(route, location, previous = 1) {
  const points = toPoints(route);
  const steps = route?.steps || [];
  if (points.length < 2 || steps.length < 2 || !location) return null;

  const current = project(points, location);
  const stepProgress = (step) =>
    project(points, { latitude: step.lat, longitude: step.lon }).progress;

  // Never move backward; skip steps that are already behind us.
  let index = Math.max(1, Math.min(previous, steps.length - 1));
  while (index < steps.length - 1 && stepProgress(steps[index]) < current.progress - AT_STEP_M) {
    index++;
  }

  const isLast = index === steps.length - 1;
  const meters = Math.max(0, stepProgress(steps[index]) - current.progress);
  const instruction = speakable(steps[index].instruction);
  const arrived = isLast && meters < AT_STEP_M && current.gap < ARRIVAL_GAP_M;

  // `text` is the English sentence; `direction` says the same thing as data so other
  // languages can build their own sentence (see directionSentence in voiceLanguage.js).
  let text;
  let direction;
  if (arrived) {
    text = "You have arrived";
    direction = { kind: "arrived" };
  } else if (meters < AT_STEP_M) {
    text = instruction;
    direction = { kind: "step", step: steps[index] };
  } else if (isLast) {
    text = `Continue straight for ${roundedMeters(meters)} meters`;
    direction = { kind: "ahead", meters: roundedMeters(meters), then: null };
  } else {
    text = `Continue straight for ${roundedMeters(meters)} meters, then ${instruction}`;
    direction = { kind: "ahead", meters: roundedMeters(meters), then: steps[index] };
  }

  const following = steps[index + 1];
  let thenText = "";
  let thenDirection = null;
  if (following) {
    const gapToFollowing = Math.max(0, stepProgress(following) - stepProgress(steps[index]));
    thenText = `Continue straight for ${roundedMeters(gapToFollowing)} meters, then ${speakable(
      following.instruction,
    )}`;
    thenDirection = { kind: "ahead", meters: roundedMeters(gapToFollowing), then: following };
  }

  let bucket = "ahead";
  if (meters < AT_STEP_M) bucket = "now";
  else if (meters <= NEAR_M) bucket = "near";
  else if (meters <= APPROACHING_M) bucket = "approaching";

  return {
    index,
    text,
    thenText,
    direction,
    thenDirection,
    meters,
    progress: current.progress,
    gap: current.gap,
    offRoute: current.gap > OFF_ROUTE_M,
    announcementKey: `${index}:${bucket}`,
    arrived,
  };
}

// Uses progress along the selected path, not straight-line distance to a report.
// Returns only the nearest pending warning per fix; the caller marks it delivered.
export function hazardWarning(route, location, announced = new Set()) {
  const points = toPoints(route);
  if (points.length < 2 || !location) return null;
  const current = project(points, location);
  if (current.gap > OFF_ROUTE_M) return null;

  const onRoute = route?.profile_route?.hazards || [];
  const onRouteIds = new Set(onRoute.map((h) => h.id));
  const avoided = (route?.walking?.hazards || []).filter((h) => !onRouteIds.has(h.id));

  const candidates = [];
  for (const [reports, isAvoided] of [
    [onRoute, false],
    [avoided, true],
  ]) {
    for (const report of reports) {
      if (!Number.isFinite(report.lat) || !Number.isFinite(report.lon)) continue;
      const target = project(points, { latitude: report.lat, longitude: report.lon });
      const meters = target.progress - current.progress;
      const outOfRange =
        target.gap > OFF_ROUTE_M || meters < -HAZARD_BEHIND_TOLERANCE_M || meters > HAZARD_FAR_M;
      if (outOfRange) continue;
      const threshold = meters <= HAZARD_NEAR_M ? HAZARD_NEAR_M : HAZARD_FAR_M;
      const key = `${report.id}:${isAvoided}:${threshold}`;
      // A near warning supersedes an undelivered far warning after a GPS jump.
      const nearAlreadySaid = announced.has(`${report.id}:${isAvoided}:${HAZARD_NEAR_M}`);
      if (announced.has(key) || (threshold === HAZARD_FAR_M && nearAlreadySaid)) continue;
      candidates.push({ key, meters, threshold, report, avoided: isAvoided });
    }
  }
  return candidates.sort((a, b) => a.meters - b.meters)[0] || null;
}
