import test from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const classes = {
  card: [".card", ".card__header", ".card__footer", ".card__title", ".card__body"],
  table: [".table-wrap", ".table", ".table .num"],
};

const styles = { card: cssRules(readStyle("card")), table: cssRules(readStyle("table")) };

for (const [file, rules] of Object.entries(styles)) {
  const declarations = rules.flatMap(({ decls }) => Object.values(decls)).join("\n");
  test(`${file}.css defines its classes`, () => {
    const selectors = new Set(rules.flatMap((rule) => rule.selectors));
    for (const selector of classes[file]) {
      assert.ok(selectors.has(selector), `${selector} missing from ${file}.css`);
    }
  });
  test(`${file}.css uses only tokens`, () => {
    const tokens = tokenNames();
    for (const v of usedVars(declarations)) assert.ok(tokens.has(v), `${v} is not a token`);
  });
  test(`${file}.css has no raw colour`, () => {
    assert.equal(hasRawColor(declarations), false);
  });
}

test("table.css keeps the header divider and clears only the last body row", () => {
  const selectors = styles.table.flatMap((rule) => rule.selectors);
  assert.ok(!selectors.some((selector) => selector.includes(".table tr:last-child")));
  const header = styles.table.find((rule) => rule.selectors.includes(".table th") && rule.decls["border-bottom"]);
  assert.ok(usedVars(header?.decls["border-bottom"] ?? "").has("--color-border"), "missing header divider");
  const lastBodyCell = styles.table.find((rule) =>
    rule.selectors.some(
      (selector) => selector.replace(/\s*>\s*/g, " > ") === ".table > :last-child > tr:last-child > td",
    ),
  );
  assert.equal(lastBodyCell?.decls["border-bottom"], "0", "last body row should have no divider");
  const hover = styles.table.find((rule) => rule.selectors.includes(".table tbody tr:hover"));
  const background = hover?.decls["background-color"] ?? hover?.decls.background ?? "";
  assert.ok(usedVars(background).has("--color-surface-2"), "missing body row hover colour");
});
