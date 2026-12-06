const { test } = require("node:test");
const assert = require("node:assert/strict");
const shouldReroute = require("../mobile/lib/reroute.cjs");

test("reroutes after two off-route fixes and the 10-second cooldown", () => {
  assert.equal(shouldReroute(1, 0, 10000, false, true), false);
  assert.equal(shouldReroute(2, 1000, 10999, false, true), false);
  assert.equal(shouldReroute(2, 1000, 11000, false, true), true);
});

test("does not reroute while a request is pending or without a destination", () => {
  assert.equal(shouldReroute(3, 0, 20000, true, true), false);
  assert.equal(shouldReroute(3, 0, 20000, false, false), false);
});
