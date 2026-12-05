import test from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const rules = cssRules(readStyle("switch"));
const declarations = rules.flatMap(({ decls }) => Object.values(decls)).join("\n");

test("switch.css defines the switch selectors", () => {
  const selectors = new Set(rules.flatMap((rule) => rule.selectors));
  for (const s of [".switch", ".switch:checked", ".switch:focus-visible", ".switch[disabled]"]) {
    assert.ok(selectors.has(s), `missing ${s}`);
  }
});

test("switch.css uses only tokens", () => {
  const tokens = tokenNames();
  for (const v of usedVars(declarations)) assert.ok(tokens.has(v), `unknown token ${v}`);
});

test("switch.css has no raw colour", () => {
  assert.equal(hasRawColor(declarations), false);
});

test("switch.css has a focus ring, disabled state and reduced motion", () => {
  const focus = rules.find(({ selectors }) => selectors.includes(".switch:focus-visible"));
  assert.ok(usedVars(focus?.decls.outline ?? "").has("--color-focus"), "missing switch focus ring");
  const disabled = rules.find(({ selectors }) => selectors.includes(".switch[disabled]"));
  assert.equal(disabled?.decls.cursor, "not-allowed");
  const reducedMotion = rules.find(
    ({ selectors, media }) => media === "(prefers-reduced-motion: reduce)" && selectors.includes(".switch::before"),
  );
  assert.equal(reducedMotion?.decls.transition, "none");
});
