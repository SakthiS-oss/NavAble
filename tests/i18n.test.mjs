import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = async (name) =>
  (
    await import(
      "data:text/javascript;base64," +
        readFileSync(new URL(`../mobile/lib/i18n/${name}.js`, import.meta.url)).toString("base64")
    )
  ).default;

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const en = await load("en");

for (const lang of ["es", "hi", "fr", "zh", "ar"]) {
  test(`${lang} translates every English key with the same placeholders`, async () => {
    const table = await load(lang);
    assert.deepEqual(Object.keys(table).sort(), Object.keys(en).sort());
    for (const [key, text] of Object.entries(en)) {
      assert.ok(table[key].trim().length > 0, `${lang} ${key} is empty`);
      assert.deepEqual(placeholders(table[key]), placeholders(text), `${lang} ${key}`);
    }
  });
}
