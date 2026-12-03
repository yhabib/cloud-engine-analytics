import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const rect = { left: 10, top: 20, right: 110, bottom: 220 };

test("isBackdropClick: inside, on the edge, outside", async () => {
  const { isBackdropClick } = await import("./ui/dialog.js");
  assert.equal(isBackdropClick(rect, 50, 100), false);
  assert.equal(isBackdropClick(rect, 10, 20), false);
  assert.equal(isBackdropClick(rect, 110, 220), false);
  assert.equal(isBackdropClick(rect, 9, 100), true);
  assert.equal(isBackdropClick(rect, 111, 100), true);
  assert.equal(isBackdropClick(rect, 50, 19), true);
  assert.equal(isBackdropClick(rect, 50, 221), true);
});

test("importing the module in node does not throw", async () => {
  const mod = await import("./ui/dialog.js");
  assert.equal(typeof mod.init, "function");
});

test("dialog.css uses only tokens and no raw colour", () => {
  const css = readStyle("dialog");
  const tokens = tokenNames();
  for (const name of usedVars(css)) assert.ok(tokens.has(name), `unknown token ${name}`);
  assert.equal(hasRawColor(css), false);
});
