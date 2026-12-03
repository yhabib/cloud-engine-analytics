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

const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({
  selectors: m[1].split(",").map((x) => x.trim()),
  body: m[2],
}));
const declares = (body, prop) => new RegExp(`(?:^|[;\\s])${prop}:`).test(body);

test("text colour is declared for rest and hover in one rule, without :not()", () => {
  const expected = {
    ".button": "--color-text",
    ".button--primary": "--color-on-accent",
    ".button--danger": "--color-on-danger",
  };
  for (const [cls, token] of Object.entries(expected)) {
    const r = rules.find(
      (r) => r.selectors.includes(cls) && r.selectors.includes(`${cls}:hover`) && !r.selectors.some((s) => s.includes(":not(")),
    );
    assert.ok(r, `missing rest+hover rule for ${cls}`);
    assert.match(r.body, new RegExp(`color:\\s*var\\(${token}\\)`), `${cls} colour`);
    if (cls === ".button") assert.match(r.body, /text-decoration:\s*none/);
  }
  // variant rules must come after the base rule (same specificity)
  const idx = (c) => css.indexOf(`${c}:hover {`);
  assert.ok(idx(".button") < idx(".button--primary") && idx(".button") < idx(".button--danger"));
});

test("no rule that excludes disabled buttons through :not() declares color", () => {
  for (const r of rules) {
    if (r.selectors.some((s) => s.includes(":not("))) {
      assert.ok(!declares(r.body, "color"), `${r.selectors.join(", ")} declares color`);
    }
  }
});

test("disabled rule: not-allowed cursor, no colour or background", () => {
  const r = rules.find((r) => r.selectors.includes('.button[disabled]') && r.selectors.includes('.button[aria-disabled="true"]'));
  assert.ok(r, "missing disabled rule");
  assert.match(r.body, /cursor:\s*not-allowed/);
  assert.ok(!declares(r.body, "color"));
  assert.ok(!declares(r.body, "background"));
  assert.ok(!declares(r.body, "border-color"));
});

test("every :hover rule that changes background excludes disabled buttons", () => {
  for (const r of rules) {
    for (const s of r.selectors) {
      if (s.endsWith(":hover") && declares(r.body, "background")) {
        assert.ok(s.includes(':not([disabled]):not([aria-disabled="true"])'), s);
      }
    }
  }
});
