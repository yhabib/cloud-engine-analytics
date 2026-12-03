import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const css = readStyle("button");

test("button.css defines every button class", () => {
  for (const c of [".button", ".button--primary", ".button--secondary", ".button--danger", ".button--ghost", ".button--sm"]) {
    assert.ok(css.includes(c), `missing ${c}`);
  }
});

test("button.css uses only tokens", () => {
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), `unknown token ${v}`);
});

test("button.css has no raw colour", () => {
  assert.equal(hasRawColor(css), false);
});

test("button.css has disabled rules and a focus ring", () => {
  assert.match(css, /\[disabled\]/);
  assert.match(css, /\[aria-disabled="true"\]/);
  assert.match(css, /cursor:\s*not-allowed/);
  assert.match(css, /:focus-visible/);
  assert.ok(usedVars(css).has("--color-focus"));
});
