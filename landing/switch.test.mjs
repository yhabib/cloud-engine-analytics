import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const css = readStyle("switch");

test("switch.css defines the switch selectors", () => {
  for (const s of [".switch", ".switch:checked", ".switch:focus-visible", ".switch[disabled]"]) {
    assert.ok(css.includes(s), `missing ${s}`);
  }
});

test("switch.css uses only tokens", () => {
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), `unknown token ${v}`);
});

test("switch.css has no raw colour", () => {
  assert.equal(hasRawColor(css), false);
});

test("switch.css has a focus ring, disabled state and reduced motion", () => {
  assert.ok(usedVars(css).has("--color-focus"));
  assert.match(css, /cursor:\s*not-allowed/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
