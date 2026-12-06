import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { uniquePlaces } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/placeResults.js", import.meta.url)).toString("base64")
);
test("duplicate Photon objects render once while distinct places remain selectable", () => {
  const place = {
    id: "W66574557:38.9859938,-76.9418577",
    name: "McKeldin Mall",
    lat: 38.9859938,
    lon: -76.9418577,
  };
  const other = { ...place, id: "another", name: "Library" };
  assert.deepEqual(uniquePlaces([place, { ...place }, other]), [place, other]);
});
