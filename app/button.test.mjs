import test from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const rules = cssRules(readStyle("button")).map((rule) => ({
  ...rule,
  selectors: rule.selectors.map((selector) =>
    selector.replace(/\[aria-disabled\s*=\s*(?:"true"|'true'|true)\s*\]/, "[aria-disabled=true]"),
  ),
}));
const declarations = rules.flatMap(({ decls }) => Object.values(decls)).join("\n");

test("button.css defines every button class", () => {
  const selectors = new Set(rules.flatMap((rule) => rule.selectors));
  for (const c of [
    ".button",
    ".button--primary",
    ".button--secondary",
    ".button--danger",
    ".button--ghost",
    ".button--sm",
  ]) {
    assert.ok(selectors.has(c), `missing ${c}`);
  }
});

test("button.css uses only tokens", () => {
  const tokens = tokenNames();
  for (const v of usedVars(declarations)) assert.ok(tokens.has(v), `unknown token ${v}`);
});

test("button.css has no raw colour", () => {
  assert.equal(hasRawColor(declarations), false);
});

test("button.css has disabled rules and a focus ring", () => {
  const disabled = rules.filter(({ decls }) => decls.cursor === "not-allowed");
  const selectors = disabled.flatMap((rule) => rule.selectors);
  assert.ok(selectors.includes(".button[disabled]"));
  assert.ok(selectors.includes(".button[aria-disabled=true]"));
  const focus = rules.find(({ selectors }) => selectors.includes(".button:focus-visible"));
  assert.ok(usedVars(focus?.decls.outline ?? "").has("--color-focus"), "missing button focus ring");
});

test("text colour is declared for rest and hover in one rule, without :not()", () => {
  const expected = {
    ".button": "--color-text",
    ".button--primary": "--color-on-accent",
    ".button--danger": "--color-on-danger",
  };
  const positions = Object.entries(expected).map(([cls, token]) => {
    const index = rules.findIndex(
      (r) =>
        r.selectors.includes(cls) &&
        r.selectors.includes(`${cls}:hover`) &&
        !r.selectors.some((s) => s.includes(":not(")),
    );
    assert.ok(index >= 0, `missing rest+hover rule for ${cls}`);
    const { decls } = rules[index];
    assert.equal(decls.color, `var(${token})`, `${cls} colour`);
    if (cls === ".button") assert.equal(decls["text-decoration"], "none");
    return index;
  });
  const [base, ...variants] = positions;
  assert.ok(
    variants.every((index) => index > base),
    "variant colour rules must follow the base rule",
  );
});

test("no rule that excludes disabled buttons through :not() declares color", () => {
  for (const r of rules) {
    if (r.selectors.some((s) => s.includes(":not("))) {
      assert.ok(!Object.hasOwn(r.decls, "color"), `${r.selectors.join(", ")} declares color`);
    }
  }
});

test("disabled rule: not-allowed cursor, no colour or background", () => {
  const r = rules.find(
    ({ selectors }) => selectors.includes(".button[disabled]") && selectors.includes(".button[aria-disabled=true]"),
  );
  assert.ok(r, "missing disabled rule");
  assert.equal(r.decls.cursor, "not-allowed");
  for (const prop of ["color", "background", "background-color", "border-color"]) {
    assert.ok(!Object.hasOwn(r.decls, prop), `disabled rule declares ${prop}`);
  }
});

test("every :hover rule that changes background excludes disabled buttons", () => {
  for (const r of rules) {
    for (const s of r.selectors) {
      if (s.endsWith(":hover") && ("background" in r.decls || "background-color" in r.decls)) {
        assert.ok(s.includes(":not([disabled])") && s.includes(":not([aria-disabled=true])"), s);
      }
    }
  }
});
