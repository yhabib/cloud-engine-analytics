import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { readStyle } from "./css-helpers.mjs";
import { build } from "./build.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "dashboard.html"), "utf8");

test("links the stylesheet and loads the bundle as a module", () => {
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css"/);
  assert.match(html, /<script type="module" src="\/dashboard\.js"><\/script>/);
});

test("has no tracker script and no inline style", () => {
  assert.doesNotMatch(html, /tracker/);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle=/);
});

test("has the report element", () => {
  assert.match(html, /<div id="report" aria-live="polite">/);
});

test("has the site select with a label", () => {
  assert.match(html, /<label for="site-select">[^<]+<\/label>/);
  assert.match(html, /<select class="select" id="site-select"/);
});

test("has the three range options", () => {
  const ids = [...html.matchAll(/data-range="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["7d", "30d", "12m"]);
  assert.equal([...html.matchAll(/aria-pressed=/g)].length, 3);
});

test("has the settings link in the header", () => {
  assert.match(html, /<a class="button button--secondary" id="settings-link" href="\/settings\.html\?canister=%ANALYTICS_ID%">Settings<\/a>/);
});

test("has the shell markers and no auth button of its own", () => {
  assert.match(html, /^\s*<!-- shell:header dashboard -->\s*\n\s*<main/m);
  assert.match(html, /<\/main>\s*\n\s*<!-- shell:footer -->/);
  assert.doesNotMatch(html, /id="auth-button"/);
});

test("built page has one auth button in the shared header, the footer and the settings link", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    const built = readFileSync(join(dir, "dashboard.html"), "utf8");
    assert.equal([...built.matchAll(/id="auth-button"/g)].length, 1);
    const header = built.match(/<header class="shell-header">[\s\S]*?<\/header>/);
    assert.ok(header);
    assert.match(header[0], /id="auth-button"/);
    assert.match(built, /<footer class="shell-footer">/);
    assert.match(built, /id="settings-link" href="\/settings\.html\?canister=aaaaa-bbbbb-ccccc-ddddd-cai"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the site field is hidden until rendered and keeps the labelled select", () => {
  assert.match(html, /<div class="dashboard-header__field" id="site-field" hidden>\s*<label for="site-select">[^<]+<\/label>\s*<select class="select" id="site-select"/);
});

test("the hidden site field is not overridden by display: grid", () => {
  assert.match(readStyle("dashboard"), /\.dashboard-header__field\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
});
