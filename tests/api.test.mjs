import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { requestJson } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/api.js", import.meta.url)).toString("base64")
);
test("timeout distinguishes waiting for headers from a stalled response body", async () => {
  const original = global.fetch;
  try {
    let signal;
    global.fetch = async (url, options) => {
      signal = options.signal;
      return new Promise(() => {});
    };
    await assert.rejects(
      requestJson("http://test", "/route/personalized", {}, 10),
      /waiting for the server response/,
    );
    assert.equal(signal.aborted, true);
    global.fetch = async () => ({
      ok: true,
      headers: { get: () => "app;dur=372" },
      json: () => new Promise(() => {}),
    });
    await assert.rejects(
      requestJson("http://test", "/route/personalized", {}, 10),
      /receiving the response body.*372/,
    );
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
    await assert.rejects(request, /canceled/);
  } finally {
    global.fetch = original;
    global.setTimeout = originalTimer;
  }
});
