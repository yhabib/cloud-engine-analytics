import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
