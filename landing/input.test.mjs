import { test } from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const input = readStyle("input");
const select = readStyle("select");

test("input.css has field, label, hint, input and states", () => {
  for (const s of [
    ".field {", ".field__label", ".field__hint", ".input {", "textarea.input",
    ".input::placeholder", ".input:focus-visible",
    '.input[aria-invalid="true"]', ".input[disabled]", "cursor: not-allowed",
    "height: var(--control-height)", "height: auto",
  ]) {
    assert.ok(input.includes(s), `missing ${s}`);
  }
});

test("select.css has select, chevron and states", () => {
  for (const s of [
    ".select {", "appearance: none", "currentColor", "padding-right",
    ".select:focus-visible", '.select[aria-invalid="true"]', ".select[disabled]",
    "cursor: not-allowed", "height: var(--control-height)",
  ]) {
    assert.ok(select.includes(s), `missing ${s}`);
  }
});

test("all used vars are tokens and no raw colours", () => {
  const tokens = tokenNames();
  for (const [name, css] of [["input", input], ["select", select]]) {
    for (const v of usedVars(css)) assert.ok(tokens.has(v), `${name}: unknown ${v}`);
    assert.equal(hasRawColor(css), false, `${name}: raw colour`);
  }
});

test("select has no vertical padding and keeps its height", () => {
  const rule = select.match(/\.select\s*\{([^}]*)\}/)[1];
  assert.match(rule, /^\s*padding:\s*0 /m);
  assert.ok(rule.includes("height: var(--control-height)"));
  assert.ok(rule.includes("line-height: var(--leading-normal)"));
});
