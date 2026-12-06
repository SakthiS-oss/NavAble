// App text in the traveler's language.
//
// The language is the one chosen in Settings (the same setting as the voice language).
// App.js calls setLanguage() on every render, before any screen renders, and the whole
// app re-renders when the setting changes, so components, hooks and alerts can all call
// t() directly. Missing keys fall back to English.
import ar from "./ar";
import en from "./en";
import es from "./es";
import fr from "./fr";
import hi from "./hi";
import zh from "./zh";

const TABLES = { en, es, hi, fr, zh, ar };
const RTL_LANGUAGES = new Set(["ar"]);

let current = "en";

const base = (language) => (language || "en-US").split("-")[0];

export function setLanguage(language) {
  current = TABLES[base(language)] ? base(language) : "en";
}

export function isRTL(language) {
  return RTL_LANGUAGES.has(base(language));
}

// t("routes.option", { number: 2, minutes: 9 }) -> "Route 2: 9 min · …"
export function t(key, params = {}) {
  const template = TABLES[current][key] ?? en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    name in params ? String(params[name]) : match,
  );
}
