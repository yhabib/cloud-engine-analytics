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

test("button hover rules set text colour so base a:hover cannot override it", () => {
  const NOT_DISABLED = ':not([disabled]):not([aria-disabled="true"])';
  const colorIn = (name) => {
    const sel = `${name}${NOT_DISABLED}:hover`;
    const m = css.match(new RegExp("(?:^|\\n)" + sel.replace(/[.:()\[\]]/g, "\\$&") + "\\s*\\{([^}]*)\\}"));
    assert.ok(m, `missing rule ${sel}`);
    return m[1].match(/(?:^|[;\s])color:\s*var\((--[\w-]+)\)/)?.[1];
  };
  assert.equal(colorIn(".button"), "--color-text");
  assert.equal(colorIn(".button--secondary"), "--color-text");
  assert.equal(colorIn(".button--ghost"), "--color-text");
  assert.equal(colorIn(".button--primary"), "--color-on-accent");
  assert.equal(colorIn(".button--danger"), "--color-on-danger");
});

test("disabled rule does not set colours or background, so rest and hover match", () => {
  const m = css.match(/\.button\[disabled\],\s*\.button\[aria-disabled="true"\]\s*\{([^}]*)\}/);
  assert.ok(m, "missing disabled rule");
  assert.doesNotMatch(m[1], /(?:^|[;\s])(color|background|border-color):/);
  // hover rules must not apply to disabled buttons
  for (const line of css.split("\n").filter((l) => /:hover\s*\{/.test(l))) {
    assert.ok(line.includes(':not([disabled]):not([aria-disabled="true"])'), line);
  }
});
