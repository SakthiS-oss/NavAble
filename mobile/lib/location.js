export function usableFix(position, now = Date.now()) {
  const coords = position?.coords;
  return (
    !!coords &&
    Number.isFinite(coords.latitude) &&
    Number.isFinite(coords.longitude) &&
    Math.abs(coords.latitude) <= 90 &&
    Math.abs(coords.longitude) <= 180 &&
    Number.isFinite(coords.accuracy) &&
    coords.accuracy >= 0 &&
    coords.accuracy <= 75 &&
    Number.isFinite(position.timestamp) &&
    now - position.timestamp >= 0 &&
    now - position.timestamp <= 30000
  );
}

// How long a saved "My location" fix can start a route without waiting for new GPS.
// Navigation follows live GPS and reroutes, so a slightly old start point is safe.
export const START_FIX_MAX_AGE_MS = 2 * 60 * 1000;

// A saved fix ({ latitude, longitude, accuracy, timestamp }) recent enough to start a route.
export function recentFix(fix, now = Date.now(), maxAgeMs = START_FIX_MAX_AGE_MS) {
  if (!fix || !Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) return null;
  const age = now - fix.timestamp;
  if (!Number.isFinite(age) || age < 0 || age > maxAgeMs) return null;
  if (!Number.isFinite(fix.accuracy) || fix.accuracy > 75) return null;
  return fix;
}

// A location failure; `code` picks the message the traveler sees ("off", "canceled",
// "timeout" or "failed"). `message` is for logs only.
function locationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

// Reuse a recent, accurate fix. A cancellable subscription avoids leaving native
// one-shot GPS requests running after the UI has already timed out.
export async function getCurrentFix(provider, timeoutMs = null, signal) {
  if (!(await provider.hasServicesEnabledAsync())) {
    throw locationError("off", "Location Services are off.");
  }
  return new Promise((resolve, reject) => {
    let finished = false;
    let subscription;
    let timer;
    const cancel = () => finish(locationError("canceled", "Location request canceled."));
    const finish = (error, position) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      subscription?.remove();
      if (error) reject(error);
      else resolve(position);
    };
    timer =
      timeoutMs == null
        ? null
        : setTimeout(
            () => finish(locationError("timeout", "Could not get an accurate current location.")),
            timeoutMs,
          );
    if (signal?.aborted) {
      cancel();
      return;
    }
    signal?.addEventListener("abort", cancel, { once: true });
    const accept = (position) => {
      if (usableFix(position)) finish(null, position);
    };
    provider
      .getLastKnownPositionAsync({ maxAge: 30000, requiredAccuracy: 75 })
      .then(accept)
      .catch(() => {});
    provider
      .watchPositionAsync(
        { accuracy: provider.Accuracy.High, distanceInterval: 0, timeInterval: 1000 },
        accept,
        (message) => finish(locationError("failed", `Location update failed: ${message}`)),
      )
      .then((value) => {
        subscription = value;
        if (finished) subscription.remove();
      })
      .catch((error) => finish(locationError("failed", String(error?.message || error))));
  });
}
