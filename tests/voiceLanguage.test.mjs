import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { LANGUAGES, words, isMyLocation, choiceNumber, localizedDirection } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/voiceLanguage.js", import.meta.url)).toString("base64")
);
test("six voice languages provide complete prompt sets", () => {
  assert.equal(LANGUAGES.length, 6);
  for (const [lang] of LANGUAGES)
    for (const value of Object.values(words(lang))) assert.ok(value.length > 0);
});
test("current location and spoken numbered choices work across languages", () => {
  for (const text of [
    "my location",
    "mi ubicación",
    "ma position",
    "मेरा स्थान",
    "我的位置",
    "موقعي",
  ])
    assert.equal(isMyLocation(text), true);
  for (const text of ["2", "two", "dos", "deux", "दो", "二", "الثاني"])
    assert.equal(choiceNumber(text), 1);
  assert.equal(choiceNumber("some unknown place"), -1);
});
test("directions translate maneuvers and preserve distances and proper names", () => {
  assert.equal(
    localizedDirection("Turn left onto Campus Drive in 100 feet", "es-ES"),
    "Gira a la izquierda hacia Campus Drive en 100 pies",
  );
  for (const [lang] of LANGUAGES)
    assert.match(localizedDirection("Turn right in 100 feet", lang), /100/);
  assert.equal(localizedDirection("Unexpected warning", "hi-IN"), "Unexpected warning");
});

test("missing language never breaks GPS guidance", () => {
  assert.equal(localizedDirection("Turn right", undefined), "Turn right");
  assert.equal(localizedDirection("Turn right", null), "Turn right");
});
test("metric advance instructions translate into all six languages", () => {
  for (const [lang] of LANGUAGES) {
    const text = localizedDirection("Continue straight for 30 meters, then Turn right", lang);
    assert.match(text, /30/);
    if (lang !== "en-US") assert.notEqual(text, "Continue straight for 30 meters, then Turn right");
  }
});

const { localizedHazard } = await import(
  "data:text/javascript;base64," +
    readFileSync(new URL("../mobile/lib/voiceLanguage.js", import.meta.url)).toString("base64")
);
test("bear and sharp maneuvers translate in every supported language", () => {
  for (const [lang] of LANGUAGES)
    for (const instruction of ["Bear left", "Bear right", "Sharp left", "Sharp right"]) {
      const spoken = localizedDirection(instruction + " onto Campus_Drive", lang);
      assert.ok(!spoken.includes("_"));
      if (lang !== "en-US") assert.ok(!spoken.startsWith(instruction));
    }
});
test("hazard templates preserve thresholds without speaking raw types or IDs", () => {
  for (const [lang] of LANGUAGES) {
    const warning = {
      threshold: 30,
      report: { id: "raw_id_123", hazard_type: "rough_surface" },
      avoided: false,
    };
    const on = localizedHazard(warning, lang),
      avoided = localizedHazard({ ...warning, avoided: true }, lang);
    assert.match(on, /30/);
    assert.ok(!on.includes("_"));
    assert.ok(!on.includes("123"));
    assert.ok(avoided.length > on.length);
  }
  assert.match(
    localizedHazard({ threshold: 10, report: { hazard_type: "unrecognized_id" } }),
    /Path issue/,
  );
});
