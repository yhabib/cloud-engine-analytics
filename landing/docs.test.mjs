import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";
import { GITHUB_URL } from "../app/shell.mjs";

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

test("has the seven sections", () => {
  const h2 = [...html.matchAll(/<h2 class="page__heading"[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(h2, [
    "Install the app",
    "Install with the script tag",
    "Recipes for dapps",
    "Content Security Policy",
    "Allowed origins and custom domains",
    "What the canister stores",
    "Limits and abuse",
  ]);
});

test("the recipes section has both calls and the privacy rule", () => {
  const section = html.match(/<section aria-labelledby="recipes-title">[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.ok(section);
  for (const t of ['cea.track("wallet_connect", "plug")', 'cea.track("canister_call_ok", "transfer")', "Never send a principal", "name:value", "1000", "64"]) {
    assert.ok(section.includes(t), t);
  }
  assert.ok(html.indexOf('aria-labelledby="script-title"') < html.indexOf('aria-labelledby="recipes-title"'));
  assert.ok(html.indexOf('aria-labelledby="recipes-title"') < html.indexOf('aria-labelledby="csp-title"'));
});

test("the limits section names the limits and the abuse paths", () => {
  const section = html.match(/<section aria-labelledby="limits-title">[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.ok(section);
  for (const word of ["3000", "429", "X-Real-IP", "Origin", "http_request_update"]) {
    assert.ok(section.includes(word), word);
  }
});

test("snippets and key terms are present", () => {
  for (const t of ["https://&lt;your-dashboard-id&gt;.icp.net/tracker.js", "script-src", "connect-src", ".ic-assets.json5", "add_site", "403"]) {
    assert.ok(html.includes(t), t);
  }
});

test("the page does not offer an npm install", () => {
  assert.ok(!html.includes("Install with the package"));
  assert.ok(!html.includes("package-title"));
  assert.ok(!html.includes("import { init }"));
  assert.ok(!html.includes("canisterUrl"));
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

const CHECKOUT = `git checkout "$(git tag --list 'v*' --sort=-v:refname | head -n 1)"`;

test("the install section has the steps, commands and copy buttons", () => {
  const sec = html.match(/<section aria-labelledby="install-title">[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.ok(sec.length > 0);
  assert.ok(html.indexOf('aria-labelledby="install-title"') < html.indexOf('aria-labelledby="script-title"'));
  const h3 = [...sec.matchAll(/<h3>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(h3, ["Install the app on your engine", "Add your site", "Add the script tag", "Upgrade"]);
  for (const t of [
    "git clone %GITHUB_URL%",
    "cd cloud-engine-analytics",
    "icp identity link web &lt;name&gt; --app &lt;engine-console-host&gt;",
    "icp identity default &lt;name&gt;",
    "bash scripts/install.sh &lt;subnet-id&gt;",
    "npm install --global @icp-sdk/icp-cli @icp-sdk/ic-wasm ic-mops",
    "Dashboard: https://&lt;app-id&gt;.icp.net",
    "Next step:",
    CHECKOUT,
    "git fetch --tags",
    "add_owner",
    "icp deploy -e ic",
    "reinstall",
  ]) assert.ok(sec.includes(t), t);
  assert.ok(!sec.includes("--subnet"));
  const ids = [...sec.matchAll(/<code id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 5);
  for (const id of ids) assert.match(sec, new RegExp(`<button type="button"[^>]*data-copy="${id}"`), id);
});

test("the page has no %LANDING_URL% and uses the dashboard tracker URL", () => {
  assert.ok(!html.includes("%LANDING_URL%"));
  assert.ok(html.includes("https://&lt;your-dashboard-id&gt;.icp.net/tracker.js"));
});

test("the head loads /ui/copy.js as a module", () => {
  const head = html.slice(0, html.indexOf("</head>"));
  assert.match(head, /<script type="module" src="\/ui\/copy\.js"><\/script>/);
});

test("built docs page has the repository URL in the clone line", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-docs-url-"));
  try {
    await build(out, {});
    const built = readFileSync(join(out, "docs", "index.html"), "utf8");
    assert.ok(built.includes(`git clone ${GITHUB_URL}`));
    assert.ok(!built.includes("%GITHUB_URL%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("built docs page links the releases page and has no placeholder", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-docs-rel-"));
  try {
    await build(out, {});
    const built = readFileSync(join(out, "docs", "index.html"), "utf8");
    assert.ok(built.includes('href="https://github.com/yhabib/cloud-engine-analytics/releases"'));
    assert.ok(!built.includes("%GITHUB_URL%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
