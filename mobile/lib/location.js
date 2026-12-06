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

// Reuse a recent, accurate fix. A cancellable subscription avoids leaving native
// one-shot GPS requests running after the UI has already timed out.
export async function getCurrentFix(provider, timeoutMs = null, signal) {
  if (!(await provider.hasServicesEnabledAsync())) {
    throw new Error("Location Services are off. Turn them on in your phone settings.");
  }
  return new Promise((resolve, reject) => {
    let finished = false;
    let subscription;
    let timer;
    const cancel = () => finish(new Error("Location request canceled."));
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
            () =>
              finish(
                new Error(
                  "Could not get an accurate current location. Enable Precise Location for Expo Go and try outdoors, or search for a starting place.",
                ),
              ),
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
        (message) => finish(new Error(`Location update failed: ${message}`)),
      )
      .then((value) => {
        subscription = value;
        if (finished) subscription.remove();
      })
      .catch((error) => finish(error));
  });
}
