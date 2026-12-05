import { test } from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const input = cssRules(readStyle("input"));
const select = cssRules(readStyle("select"));

function declarationsFor(rules, selector) {
  const rule = rules.find(({ selectors }) => selectors.includes(selector));
  assert.ok(rule, `missing ${selector}`);
  return rule.decls;
}

function checkControlStates(rules, control) {
  const focus = declarationsFor(rules, `${control}:focus-visible`);
  assert.ok(usedVars(focus["box-shadow"] ?? "").has("--color-focus"), `missing ${control} focus ring`);
  const invalid = rules.find(({ selectors }) =>
    selectors.some(
      (selector) =>
        selector.replace(/\[aria-invalid\s*=\s*(?:"true"|'true'|true)\s*\]/, "[aria-invalid=true]") ===
        `${control}[aria-invalid=true]`,
    ),
  );
  assert.ok(invalid, `missing ${control} invalid state`);
  assert.equal(declarationsFor(rules, `${control}[disabled]`).cursor, "not-allowed");
}

test("input.css has field, label, hint, input and states", () => {
  for (const selector of [".field", ".field__label", ".field__hint", ".input::placeholder"]) {
    declarationsFor(input, selector);
  }
  assert.equal(declarationsFor(input, ".input").height, "var(--control-height)");
  assert.equal(declarationsFor(input, "textarea.input").height, "auto");
  checkControlStates(input, ".input");
});

test("select.css has select, chevron and states", () => {
  const decls = declarationsFor(select, ".select");
  assert.equal(decls.appearance, "none");
  assert.match(decls["background-image"] ?? "", /\bcurrentcolor\b/i);
  assert.ok(decls["padding-right"], "missing space for the select chevron");
  checkControlStates(select, ".select");
});

test("all used vars are tokens and no raw colours", () => {
  const tokens = tokenNames();
  for (const [name, rules] of [
    ["input", input],
    ["select", select],
  ]) {
    const declarations = rules.flatMap(({ decls }) => Object.values(decls)).join("\n");
    for (const v of usedVars(declarations)) assert.ok(tokens.has(v), `${name}: unknown ${v}`);
    assert.equal(hasRawColor(declarations), false, `${name}: raw colour`);
  }
});

test("select has no vertical padding and keeps its height", () => {
  const decls = declarationsFor(select, ".select");
  const [top, , bottom = top] = decls.padding?.split(/ (?![^()]*\))/) ?? [];
  assert.equal(decls["padding-top"] ?? top, "0");
  assert.equal(decls["padding-bottom"] ?? bottom, "0");
  assert.equal(decls.height, "var(--control-height)");
  assert.equal(decls["line-height"], "var(--leading-normal)");
});
