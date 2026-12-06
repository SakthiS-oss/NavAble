import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { getCurrentFix, recentFix, usableFix } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/location.js", import.meta.url)).toString("base64")
);
const fix = () => ({
  coords: { latitude: 38.98596, longitude: -76.94512, accuracy: 12 },
  timestamp: Date.now(),
});
const provider = (overrides = {}) => ({
  Accuracy: { High: 4 },
  hasServicesEnabledAsync: async () => true,
  getLastKnownPositionAsync: async () => null,
  ...overrides,
});
test("uses recent fix and cleans up a late watch subscription", async () => {
  let removed = 0;
  const position = fix();
  const result = await getCurrentFix(
    provider({
      getLastKnownPositionAsync: async () => position,
      watchPositionAsync: () =>
        new Promise((resolve) => setTimeout(() => resolve({ remove: () => removed++ }), 10)),
    }),
    100,
  );
  assert.equal(result, position);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(removed, 1);
});
test("ignores stale and imprecise fixes, then accepts a fresh update", async () => {
  const stale = { ...fix(), timestamp: Date.now() - 60000 };
  let removed = 0;
  assert.equal(usableFix(stale), false);
  assert.equal(usableFix({ ...fix(), coords: { ...fix().coords, accuracy: 500 } }), false);
  const result = await getCurrentFix(
    provider({
      getLastKnownPositionAsync: async () => stale,
      watchPositionAsync: async (options, callback) => {
        setTimeout(() => callback(fix()), 5);
        return { remove: () => removed++ };
      },
    }),
    100,
  );
  assert.equal(result.coords.accuracy, 12);
  assert.equal(removed, 1);
});
test("times out and removes the native subscription", async () => {
  let removed = 0;
  await assert.rejects(
    getCurrentFix(provider({ watchPositionAsync: async () => ({ remove: () => removed++ }) }), 10),
    /accurate current location/,
  );
  assert.equal(removed, 1);
});
test("explains disabled services without starting GPS", async () => {
  await assert.rejects(
    getCurrentFix(
      provider({
        hasServicesEnabledAsync: async () => false,
        watchPositionAsync: () => assert.fail("must not watch"),
      }),
    ),
    /Location Services are off/,
  );
});
test("GPS has no default deadline and cancellation removes a late subscription", async () => {
  const originalTimer = global.setTimeout;
  let timers = 0,
    removed = 0,
    resolveWatch;
  const controller = new AbortController();
  try {
    global.setTimeout = (...args) => {
      timers++;
      return originalTimer(...args);
    };
    const request = getCurrentFix(
      provider({
        watchPositionAsync: () =>
          new Promise((resolve) => {
            resolveWatch = resolve;
          }),
      }),
      undefined,
      controller.signal,
    );
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(timers, 0);
    controller.abort();
    await assert.rejects(request, /canceled/);
    resolveWatch({ remove: () => removed++ });
    await Promise.resolve();
    assert.equal(removed, 1);
  } finally {
    global.setTimeout = originalTimer;
  }
});
test("a saved fix starts a route only while recent and accurate", () => {
  const now = 1_000_000;
  const saved = { latitude: 38.98, longitude: -76.94, accuracy: 20, timestamp: now - 60_000 };
  assert.equal(recentFix(saved, now), saved);
  assert.equal(recentFix({ ...saved, timestamp: now - 3 * 60_000 }, now), null);
  assert.equal(recentFix({ ...saved, accuracy: 200 }, now), null);
  assert.equal(recentFix({ ...saved, timestamp: now + 5_000 }, now), null);
  assert.equal(recentFix(null, now), null);
});
