import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const classes = {
  card: [".card", ".card__header", ".card__footer", ".card__title", ".card__body"],
  table: [".table-wrap", ".table", ".num"],
};

for (const [file, names] of Object.entries(classes)) {
  const css = readStyle(file);
  test(`${file}.css defines its classes`, () => {
    for (const name of names) {
      assert.ok(css.includes(name), `${name} missing from ${file}.css`);
    }
  });
  test(`${file}.css uses only tokens`, () => {
    const tokens = tokenNames();
    for (const v of usedVars(css)) assert.ok(tokens.has(v), `${v} is not a token`);
  });
  test(`${file}.css has no raw colour`, () => {
    assert.equal(hasRawColor(css), false);
  });
}
