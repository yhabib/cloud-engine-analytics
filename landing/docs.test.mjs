import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const file = join(dirname(fileURLToPath(import.meta.url)), "docs", "index.html");

test("docs page exists", () => assert.ok(existsSync(file)));

const html = existsSync(file) ? readFileSync(file, "utf8") : "";

test("links the stylesheet and has the shell markers once, around main", () => {
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css">/);
  const count = (re) => html.match(re)?.length ?? 0;
  assert.equal(count(/<!-- shell:header docs -->/g), 1);
  assert.equal(count(/<!-- shell:footer -->/g), 1);
  assert.equal(count(/<!-- shell:theme -->/g), 1);
  assert.ok(html.indexOf("<!-- shell:theme -->") < html.indexOf('rel="stylesheet"'));
  assert.ok(html.indexOf("<!-- shell:header docs -->") < html.indexOf("<main"));
  assert.ok(html.indexOf("<!-- shell:footer -->") > html.indexOf("</main>"));
});

test("the built docs page has the shared header and footer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-docs-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai", APP_CANISTER_ID: "rrkah-fqaaa-aaaaa-aaaaq-cai" });
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    assert.equal(out.match(/class="shell-header"/g)?.length, 1);
    assert.equal(out.match(/class="shell-footer"/g)?.length, 1);
    assert.ok(out.includes('href="/index.html"'));
    assert.ok(out.includes('href="https://rrkah-fqaaa-aaaaa-aaaaq-cai.icp.net/sites/landing"'));
    assert.match(out, /<a [^>]*href="\/docs\/index\.html[^"]*"[^>]*aria-current="page"[^>]*>Docs<\/a>|<a [^>]*aria-current="page"[^>]*href="\/docs\/index\.html[^"]*"[^>]*>Docs<\/a>/);
    assert.ok(!out.includes('id="auth-button"'));
    assert.ok(!out.includes("shell:"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
