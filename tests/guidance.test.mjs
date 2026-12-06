import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { guidance } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/guidance.js", import.meta.url)).toString("base64")
);
const route = {
  profile_route: {
    points: [
      [39, -77],
      [39.001, -77],
      [39.001, -76.999],
    ],
  },
  steps: [
    { lat: 39, lon: -77, instruction: "Continue straight" },
    { lat: 39.001, lon: -77, instruction: "Turn right" },
    { lat: 39.001, lon: -76.999, instruction: "You have arrived" },
  ],
};
test("announces distance in meters before the next turn", () => {
  const next = guidance(route, { latitude: 39.00073, longitude: -77 });
  assert.equal(next.text, "Continue straight for 30 meters, then Turn right");
  assert.equal(next.offRoute, false);
});
test("advances past a completed turn without jumping backward", () => {
  const next = guidance(route, { latitude: 39.001, longitude: -76.9995 }, 1);
  assert.equal(next.index, 2);
  assert.match(next.text, /meters/);
});
test("detects arrival and positions off the route", () => {
  assert.equal(guidance(route, { latitude: 39.001, longitude: -76.999 }, 2).arrived, true);
  assert.equal(guidance(route, { latitude: 40, longitude: -77 }).offRoute, true);
});

test("walking updates remaining distance, next turn and arrival", () => {
  const a = guidance(route, { latitude: 39.0005, longitude: -77 });
  const b = guidance(route, { latitude: 39.0008, longitude: -77 }, a.index);
  assert.ok(b.meters < a.meters);
  assert.equal(b.index, 1);
  assert.match(a.thenText, /meters/);
  const turn = guidance(route, { latitude: 39.001, longitude: -77 }, b.index);
  assert.equal(turn.text, "Turn right");
  const after = guidance(route, { latitude: 39.001, longitude: -76.9995 }, turn.index);
  assert.equal(after.index, 2);
});

const { hazardWarning } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/guidance.js", import.meta.url)).toString("base64")
);
const report = { id: "private_raw_id", lat: 39.0005, lon: -77, hazard_type: "rough_surface" };
const hazardRoute = { ...route, profile_route: { ...route.profile_route, hazards: [report] } };
test("hazards announce at 30 and 10 meters along the route, once each", () => {
  const seen = new Set(),
    at = (m) => ({ latitude: report.lat - m / 111320, longitude: -77 });
  assert.equal(hazardWarning(hazardRoute, at(40), seen), null);
  const first = hazardWarning(hazardRoute, at(29), seen);
  assert.equal(first.threshold, 30);
  seen.add(first.key);
  assert.equal(hazardWarning(hazardRoute, at(20), seen), null);
  const near = hazardWarning(hazardRoute, at(9), seen);
  assert.equal(near.threshold, 10);
  seen.add(near.key);
  assert.equal(hazardWarning(hazardRoute, at(5), seen), null);
  assert.equal(hazardWarning(hazardRoute, at(-20), new Set()), null);
});
test("avoided reports are distinguished and distant reports do not announce", () => {
  const r = { ...route, walking: { hazards: [report] } };
  const warning = hazardWarning(r, { latitude: 39.0003, longitude: -77 });
  assert.equal(warning.avoided, true);
  assert.equal(
    hazardWarning(
      { ...r, walking: { hazards: [{ ...report, lon: -76.99 }] } },
      { latitude: 39.0003, longitude: -77 },
    ),
    null,
  );
  assert.equal(hazardWarning(r, { latitude: 40, longitude: -77 }), null);
});
test("a GPS jump sends the 10 meter warning without stale 30 meter warnings", () => {
  const seen = new Set(),
    near = hazardWarning(hazardRoute, { latitude: 39.00045, longitude: -77 }, seen);
  assert.equal(near.threshold, 10);
  seen.add(near.key);
  assert.equal(hazardWarning(hazardRoute, { latitude: 39.0003, longitude: -77 }, seen), null);
});

test("guidance describes the same direction as data and keeps the English text", () => {
  const start = guidance(route, { latitude: 39, longitude: -77 }, 1);
  assert.match(start.text, /^Continue straight for \d+ meters, then Turn right$/);
  assert.equal(start.direction.kind, "ahead");
  assert.equal(start.direction.then, route.steps[1]);
  assert.equal(start.thenDirection.then, route.steps[2]);
  const end = guidance(route, { latitude: 39.001, longitude: -76.999 }, 2);
  assert.equal(end.text, "You have arrived");
  assert.deepEqual(end.direction, { kind: "arrived" });
});
