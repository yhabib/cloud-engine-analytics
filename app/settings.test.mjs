import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "settings.html"), "utf8");

test("has the canister meta", () => {
  assert.match(html, /<meta name="analytics-canister-id" content="%ANALYTICS_ID%">/);
});

test("links the stylesheet and loads the bundle as a module", () => {
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css"/);
  assert.match(html, /<script type="module" src="\/settings\.js"><\/script>/);
});

test("has no tracker script and no inline style; the only inline script is the theme one", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /tracker/);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle=/);
});

test("has the two hidden sections in order", () => {
  const ids = [...html.matchAll(/<section id="([^"]+)" class="settings__section" hidden><\/section>/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["sites-section", "owners-section"]);
  assert.equal([...html.matchAll(/<section\b/g)].length, 2);
});

test("has the page content and the shell markers", () => {
  assert.match(html, /<h1[^>]*>Settings<\/h1>/);
  assert.match(html, /id="principal"/);
  assert.match(html, /<p[^>]*id="message" role="status"/);
  assert.match(html, /id="gate"/);
  assert.match(html, /^ *<!-- shell:header settings -->\n *<main/m);
  assert.match(html, /<\/main>\n *<!-- shell:footer -->$/m);
  assert.doesNotMatch(html, /id="auth-button"/);
  assert.doesNotMatch(html, /id="dashboard-link"/);
});

test("built page has the shared header with sign-in, dashboard link and footer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "settings-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    const out = readFileSync(join(dir, "settings", "index.html"), "utf8");

test("has the canister meta", () => {
  assert.match(html, /<meta name="analytics-canister-id" content="%ANALYTICS_ID%">/);
});
    assert.equal([...out.matchAll(/id="auth-button"/g)].length, 1);
    const header = out.match(/<header class="shell-header">[\s\S]*?<\/header>/)[0];
    assert.match(header, /id="auth-button"/);
    assert.match(out, /href="\/sites" data-canister-link>Dashboard</);
    assert.match(out, /<footer class="shell-footer">/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
