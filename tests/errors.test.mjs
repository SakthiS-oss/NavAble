import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const load = async (path) =>
  import(
    "data:text/javascript;base64," + readFileSync(new URL(path, import.meta.url)).toString("base64")
  );
const { friendlyError, userMessage } = await load("../mobile/lib/errors.js");
const { ApiError } = await load("../mobile/lib/api.js");
const t = (key) => `<${key}>`;

test("technical failures become plain messages and never show their details", () => {
  const cases = [
    [new ApiError("offline", "No response: /route: Network request failed"), "<error.offline>"],
    [new ApiError("timeout", "Timed out after 30s"), "<error.timeout>"],
    [new ApiError("server", "HTTP 500: /route", 500), "<error.server>"],
    [new ApiError("busy", "HTTP 429", 429), "<error.busy>"],
    [new ApiError("rejected", "HTTP 422: /report: Field required", 422), "<report.sendFailed>"],
    [new TypeError("undefined is not an object"), "<report.sendFailed>"],
  ];
  for (const [error, expected] of cases)
    assert.equal(userMessage(error, "report.sendFailed", t), expected);
});

test("location failures explain what to do, and cancellations show nothing", () => {
  const coded = (code) => Object.assign(new Error("internal"), { code });
  assert.equal(userMessage(coded("off"), "x", t), "<error.locationOff>");
  assert.equal(userMessage(coded("timeout"), "x", t), "<error.locationTimeout>");
  assert.equal(userMessage(coded("canceled"), "x", t), "");
  assert.equal(userMessage(new ApiError("canceled", "Canceled"), "x", t), "");
});

test("messages already written for the traveler pass through", () => {
  assert.equal(
    userMessage(friendlyError("Allow microphone access."), "x", t),
    "Allow microphone access.",
  );
});
