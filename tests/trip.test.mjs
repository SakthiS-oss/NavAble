import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { remainingTrip } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/trip.js", import.meta.url)).toString("base64")
);
const points = [
  { latitude: 39, longitude: -77 },
  { latitude: 39.001, longitude: -77 },
];
const route = { length_m: 111, minutes: 2 };
test("preview displays the full trip", () =>
  assert.deepEqual(remainingTrip(points, null, route), { distance: 111, minutes: 2 }));
test("progress reduces distance and time along a path segment", () => {
  const result = remainingTrip(points, { latitude: 39.0005, longitude: -77 }, route);
  assert.ok(Math.abs(result.distance - 56) <= 1);
  assert.equal(result.minutes, 1);
});
test("destination reaches zero and off-route GPS does not invent progress", () => {
  assert.deepEqual(remainingTrip(points, points[1], route), { distance: 0, minutes: 0 });
  assert.deepEqual(remainingTrip(points, { latitude: 40, longitude: -77 }, route), {
    distance: 111,
    minutes: 2,
  });
});
