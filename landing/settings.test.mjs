import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "settings.html"), "utf8");

test("links the stylesheet and loads the bundle as a module", () => {
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css"/);
  assert.match(html, /<script type="module" src="\/settings\.js"><\/script>/);
});

test("has no tracker script and no inline style", () => {
  assert.doesNotMatch(html, /tracker/);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle=/);
});

test("has the four hidden sections in order", () => {
  const ids = [...html.matchAll(/<section id="([^"]+)" class="settings__section" hidden><\/section>/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["sites-section", "site-settings-section", "delete-data-section", "owners-section"]);
  assert.equal([...html.matchAll(/<section\b/g)].length, 4);
});

test("has the header controls", () => {
  assert.match(html, /<h1[^>]*>Settings<\/h1>/);
  assert.match(html, /id="dashboard-link" href="\/dashboard\.html\?canister=%ANALYTICS_ID%"/);
  assert.match(html, /id="principal"/);
  assert.match(html, /<button[^>]*id="auth-button"/);
  assert.match(html, /<p[^>]*id="message" role="status"/);
  assert.match(html, /id="gate"/);
});

test("settings.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("settings");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
  for (const c of ["settings__section", "settings__form", "settings__actions", "settings__error"]) {
    assert.ok(css.includes(`.${c}`), c);
  }
});
