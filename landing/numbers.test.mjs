import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

function block(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(?:^|[}\\s])${escaped}\\s*{([^}]*)}`));
  assert.ok(m, `${selector} rule missing`);
  return m[1];
}

const targets = [
  ["dashboard", ".dashboard__tile-value"],
  ["dashboard", ".chart__label--y"],
  ["table", ".table .num"],
];

for (const [file, selector] of targets) {
  test(`${selector} uses the mono font with tabular figures`, () => {
    const body = block(readStyle(file), selector);
    assert.match(body, /font-family:\s*var\(--font-mono\)/);
    assert.match(body, /font-variant-numeric:\s*tabular-nums/);
  });
}

for (const file of ["dashboard", "table"]) {
  const css = readStyle(file);
  test(`${file}.css uses only tokens`, () => {
    const tokens = tokenNames();
    for (const v of usedVars(css)) assert.ok(tokens.has(v), `${v} is not a token`);
  });
  test(`${file}.css has no raw colour`, () => {
    assert.equal(hasRawColor(css), false);
  });
}
