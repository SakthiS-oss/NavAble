// Remaining distance and time for the trip summary. Kept free of imports for Node tests.

const METERS_PER_DEGREE = 111320;
// Further than this from the route, progress is ignored so the estimate never shrinks
// just because the traveler wandered off the line.
const MAX_PROGRESS_GAP_M = 50;

export function remainingTrip(points, location, route) {
  const total = route?.length_m || 0;
  if (!location || points.length < 2) {
    return { distance: Math.round(total), minutes: route?.minutes || 0 };
  }

  // Work in meters around the current location (an equirectangular projection).
  const cos = Math.cos((location.latitude * Math.PI) / 180);
  const toLocal = (point) => ({
    x: (point.longitude - location.longitude) * METERS_PER_DEGREE * cos,
    y: (point.latitude - location.latitude) * METERS_PER_DEGREE,
  });

  let length = 0;
  let best = Infinity;
  let progress = 0;
  for (let i = 1; i < points.length; i++) {
    const a = toLocal(points[i - 1]);
    const b = toLocal(points[i]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const squared = dx * dx + dy * dy;
    const segment = Math.sqrt(squared);
    const t = squared ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / squared)) : 0;
    const gap = Math.hypot(a.x + t * dx, a.y + t * dy);
    if (gap < best) {
      best = gap;
      progress = length + t * segment;
    }
    length += segment;
  }

  const fraction = best > MAX_PROGRESS_GAP_M || !length ? 1 : Math.max(0, 1 - progress / length);
  return {
    distance: Math.round(total * fraction),
    minutes: Math.round((route?.minutes || 0) * fraction * 10) / 10,
  };
}
