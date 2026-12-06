import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { ApiError, requestJson } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/api.js", import.meta.url)).toString("base64")
);
test("timeouts reject with a timeout kind and abort the request", async () => {
  const original = global.fetch;
  try {
    let signal;
    global.fetch = async (url, options) => {
      signal = options.signal;
      return new Promise(() => {});
    };
    await assert.rejects(requestJson("http://test", "/route/personalized", {}, 10), {
      kind: "timeout",
    });
    assert.equal(signal.aborted, true);
    global.fetch = async () => ({ ok: true, json: () => new Promise(() => {}) });
    await assert.rejects(requestJson("http://test", "/route/personalized", {}, 10), {
      kind: "timeout",
    });
  } finally {
    global.fetch = original;
  }
});
test("failures say what went wrong without exposing it as the message to show", async () => {
  const original = global.fetch;
  const respond = (status, body) => async () => ({
    ok: status < 400,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError("Unexpected token <");
      return body;
    },
  });
  try {
    global.fetch = async () => {
      throw new TypeError("Network request failed");
    };
    await assert.rejects(requestJson("http://test", "/health"), { kind: "offline" });
    global.fetch = respond(500, undefined);
    await assert.rejects(requestJson("http://test", "/route"), { kind: "server", status: 500 });
    global.fetch = respond(429, { detail: "Too many searches" });
    await assert.rejects(requestJson("http://test", "/places/search"), { kind: "busy" });
    global.fetch = respond(422, { detail: [{ loc: ["body"], msg: "Field required" }] });
    const error = await requestJson("http://test", "/report").catch((e) => e);
    assert.ok(error instanceof ApiError);
    assert.equal(error.kind, "rejected");
    assert.equal(error.status, 422);
  } finally {
    global.fetch = original;
  }
});
test("successful response is returned without waiting for deadline", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => ({ ok: true, json: async () => ({ steps: [] }) });
    assert.deepEqual(await requestJson("http://test", "/route", {}, 100), { steps: [] });
  } finally {
    global.fetch = original;
  }
});
test("null timeout installs no deadline and permits manual cancellation", async () => {
  const original = global.fetch,
    originalTimer = global.setTimeout;
  let timers = 0;
  try {
    global.setTimeout = (...args) => {
      timers++;
      return originalTimer(...args);
    };
    global.fetch = async () => new Promise(() => {});
    const controller = new AbortController();
    const request = requestJson(
      "http://test",
      "/route/personalized",
      { signal: controller.signal },
      null,
    );
    assert.equal(timers, 0);
    controller.abort();
    await assert.rejects(request, { kind: "canceled" });
  } finally {
    global.fetch = original;
    global.setTimeout = originalTimer;
  }
});
