import { test } from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const { nextTabIndex } = await import("@cloud-engine-analytics/shared/ui/tabs.ts");

test("nextTabIndex handles arrows with wrapping", () => {
  assert.equal(nextTabIndex(0, "ArrowRight", 3), 1);
  assert.equal(nextTabIndex(2, "ArrowRight", 3), 0);
  assert.equal(nextTabIndex(2, "ArrowLeft", 3), 1);
  assert.equal(nextTabIndex(0, "ArrowLeft", 3), 2);
});

test("nextTabIndex handles Home and End", () => {
  assert.equal(nextTabIndex(1, "Home", 4), 0);
  assert.equal(nextTabIndex(1, "End", 4), 3);
});

test("nextTabIndex returns null for other keys", () => {
  for (const key of ["Enter", " ", "Tab", "a", "ArrowUp", "ArrowDown"]) {
    assert.equal(nextTabIndex(0, key, 3), null);
  }
});

test("tabs.css uses only tokens and no raw colour", () => {
  const rules = cssRules(readStyle("tabs"));
  const declarations = rules.flatMap(({ decls }) => Object.values(decls)).join("\n");
  const tokens = tokenNames();
  for (const name of usedVars(declarations)) assert.ok(tokens.has(name), name);
  assert.equal(hasRawColor(declarations), false);
});
