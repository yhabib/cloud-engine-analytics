import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const file = join(dirname(fileURLToPath(import.meta.url)), "docs", "index.html");

test("docs page exists", () => assert.ok(existsSync(file)));

const html = existsSync(file) ? readFileSync(file, "utf8") : "";

test("links the stylesheet and back to the landing page", () => {
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css">/);
  assert.match(html, /<a href="\/index\.html\?canister=%ANALYTICS_ID%">/);
});

test("has the tracker tag for the landing site", () => {
  const tag = html.match(/<script\b[^>]*\bsrc="\/tracker\.js"[^>]*>/)?.[0] ?? "";
  assert.match(tag, /\bdefer\b/);
  assert.match(tag, /data-site-id="landing"/);
  assert.match(tag, /data-canister-url="%ANALYTICS_URL%"/);
});

test("has the five sections", () => {
  const h2 = [...html.matchAll(/<h2 class="page__heading"[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(h2, [
    "Install with the script tag",
    "Install with the package",
    "Content Security Policy",
    "Allowed origins and custom domains",
    "What the canister stores",
  ]);
});

test("snippets and key terms are present", () => {
  for (const t of ["%LANDING_URL%/tracker.js", "npm install cloud-engine-analytics", "init(", "script-src", "connect-src", ".ic-assets.json5", "add_site", "403"]) {
    assert.ok(html.includes(t), t);
  }
});

test("the page does not contain the old name", () => {
  assert.ok(!html.includes("icp" + "board"));
});

test("every aria-controls target exists", () => {
  for (const m of html.matchAll(/aria-controls="([^"]+)"/g)) assert.ok(html.includes(`id="${m[1]}"`), m[1]);
});

test("no style element and no style attribute", () => {
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle=/i);
});
