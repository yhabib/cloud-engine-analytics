import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, trackerFile } from "./build.mjs";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const here = dirname(fileURLToPath(import.meta.url));

const html = readFileSync(join(here, "index.html"), "utf8");

test("index.html scripts: one inline theme script, one deferred classic tracker, four modules", () => {
  const tags = html.match(/<script\b[^>]*>/gi) ?? [];
  const attr = (tag, n) => tag.match(new RegExp(`\\s${n}(?:="([^"]*)")?(?=[\\s>])`))?.[1] ?? (new RegExp(`\\s${n}(?=[\\s>])`).test(tag) ? "" : undefined);
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  const classic = tags.filter((t) => attr(t, "type") === undefined || attr(t, "type") === "text/javascript");
  assert.equal(classic.length, 1);
  assert.equal(attr(classic[0], "src"), "/tracker.js");
  assert.notEqual(attr(classic[0], "defer"), undefined);
  assert.equal(attr(classic[0], "data-site-id"), "landing");
  assert.equal(attr(classic[0], "data-canister-url"), "%ANALYTICS_URL%");
  const others = tags.filter((t) => !classic.includes(t));
  assert.deepEqual(others.map((t) => [attr(t, "type"), attr(t, "src")]), [["module", "/ui/tabs.js"], ["module", "/ui/copy.js"], ["module", "/preview.js"]]);
});

test("page.css uses only tokens and no raw colour", () => {
  const css = readStyle("page");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});

test("page.css wraps the long snippet", () => {
  assert.match(readStyle("page"), /\.snippet--wrap\s*\{[^}]*white-space:\s*pre-wrap/);
});

test("index.html has no placeholder wording", () => {
  assert.doesNotMatch(html, /placeholder|sample/i);
});

test("hero has headline, lead, two buttons and the preview mount", () => {
  const hero = html.match(/<section class="hero"[\s\S]*?<\/section>/)[0];
  assert.equal((hero.match(/<h1\b/g) ?? []).length, 1);
  assert.equal((hero.match(/<p class="hero__lead">/g) ?? []).length, 1);
  assert.ok(!html.includes("hero__note"));
  assert.ok(hero.includes('<a class="button button--primary" href="/dashboard.html?canister=%ANALYTICS_ID%&site=landing">See this page\'s stats</a>'));
  assert.ok(hero.includes('<a class="button button--secondary" href="/docs/index.html?canister=%ANALYTICS_ID%">Read the docs</a>'));
  const mount = '<div class="preview" id="preview" data-canister="%ANALYTICS_ID%" data-site="landing" aria-live="polite"></div>';
  assert.ok(hero.includes(mount));
  assert.ok(hero.indexOf(mount) > hero.indexOf("hero__actions"));
});

test("three features titled Private, Sovereign and Lightweight", () => {
  const section = html.match(/<ul class="features">[\s\S]*?<\/ul>/)[0];
  const items = section.split('<li class="features__item">').slice(1);
  assert.equal(items.length, 3);
  assert.deepEqual([...section.matchAll(/class="features__title">([^<]*)</g)].map((m) => m[1]), ["Private", "Sovereign", "Lightweight"]);
  for (const i of items) assert.match(i, /<svg class="features__icon"[^>]*aria-hidden="true"/);
  assert.ok(!html.match(/<section aria-labelledby="points-title">[\s\S]*?<\/section>/)[0].includes('class="card"'));
  assert.doesNotMatch(section, /#[0-9a-f]{3,8}\b|rgb|hsl/i);
});

test("install snippets", () => {
  const codes = [...html.matchAll(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/g)].map((m) => m[1]);
  assert.ok(html.includes('<pre class="snippet snippet--wrap"><code id="install-snippet">'));
  assert.match(html, /<button type="button"[^>]*data-copy="install-snippet"[^>]*>Copy<\/button>/);
  assert.equal(codes.length, 2);
  assert.ok(codes[0].includes('&lt;script defer src="%LANDING_URL%/tracker.js"'));
  assert.ok(codes[0].includes("data-site-id"));
  assert.ok(codes[0].includes("data-canister-url"));
  assert.ok(codes[1].includes("cea.track("));
});

test("links to the public dashboard", () => {
  assert.ok(html.includes('<a class="button button--primary" href="/dashboard.html?canister=%ANALYTICS_ID%&site=landing">'));
  assert.ok(!html.includes('href="/dashboard/'));
  assert.ok(!html.includes('href="/docs/"'));
});

test("index.html uses button, card and tabs and no style element", () => {
  for (const c of ["button", "card", "tabs"]) {
    assert.match(html, new RegExp(`class="[^"]*\\b${c}\\b`), c);
  }
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle=/i);
});

test("every aria-controls target exists", () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]));
  const refs = [...html.matchAll(/\saria-controls="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2);
  for (const r of refs) assert.ok(ids.has(r), r);
});

test("build fills the canister URLs", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, { ANALYTICS_CANISTER_ID: "aaaaa-aa", LANDING_CANISTER_ID: "bbbbb-bb" });
    const built = readFileSync(join(out, "index.html"), "utf8");
    assert.ok(built.includes('data-canister-url="https://aaaaa-aa.icp.net"'));
    assert.ok(built.includes("https://bbbbb-bb.icp.net/tracker.js"));
    assert.ok(!built.includes("%"));
    assert.ok(built.includes('href="/dashboard.html?canister=aaaaa-aa&site=landing"'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build fills the preview canister", async () => {
  for (const [env, want] of [[{ ANALYTICS_CANISTER_ID: "aaaaa-aa" }, "aaaaa-aa"], [{}, ""]]) {
    const out = mkdtempSync(join(tmpdir(), "landing-"));
    try {
      await build(out, env);
      const built = readFileSync(join(out, "index.html"), "utf8");
      assert.ok(built.includes(`id="preview" data-canister="${want}" data-site="landing"`));
      assert.ok(!built.includes("%"));
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }
});

test("build without canister IDs leaves the tracker off", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {});
    const built = readFileSync(join(out, "index.html"), "utf8");
    assert.ok(built.includes('data-site-id="landing" data-canister-url=""'));
    assert.ok(!built.includes("%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build output contains ui/tabs.js and ui/dialog.js", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    assert.ok(existsSync(join(out, "ui/tabs.js")));
    assert.ok(existsSync(join(out, "ui/dialog.js")));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build writes index.html and a byte-identical tracker.js", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    assert.ok(existsSync(join(out, "index.html")));
    assert.ok(readFileSync(join(out, "tracker.js")).equals(readFileSync(trackerFile)));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("index.html links /styles.css", () => {
  const html = readFileSync(join(here, "index.html"), "utf8");
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css">/);
});

test("build writes styles.css starting with tokens.css and containing base.css", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    const css = readFileSync(join(out, "styles.css"), "utf8");
    assert.ok(css.startsWith(readFileSync(join(here, "styles/tokens.css"), "utf8")));
    assert.ok(css.includes(readFileSync(join(here, "styles/base.css"), "utf8")));
    assert.ok(css.indexOf("box-sizing") > css.indexOf("--control-height"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build works while landing/ui does not exist", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    if (!existsSync(join(here, "ui"))) assert.ok(!existsSync(join(out, "ui")));
    assert.ok(existsSync(join(out, "styles.css")));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("links to the docs page from the hero and the install section", () => {
  assert.ok(html.includes('<a class="button button--secondary" href="/docs/index.html?canister=%ANALYTICS_ID%">Read the docs</a>'));
  const hero = html.match(/<div class="hero__actions">([\s\S]*?)<\/div>/)[1];
  assert.ok(hero.includes('<a class="button button--secondary" href="/docs/index.html?canister=%ANALYTICS_ID%">Read the docs</a>'));
  assert.ok(html.split('href="/docs/index.html?canister=%ANALYTICS_ID%"').length - 1 >= 2);
});

test("index.html has the shell markers once, header before main and footer after", () => {
  const count = (s) => html.split(s).length - 1;
  assert.equal(count("<!-- shell:header landing -->"), 1);
  assert.equal(count("<!-- shell:footer -->"), 1);
  assert.ok(html.includes("<body>\n<!-- shell:header landing -->\n<main"));
  assert.ok(html.indexOf("<!-- shell:header landing -->") < html.indexOf("<main"));
  assert.ok(html.indexOf("<!-- shell:footer -->") > html.indexOf("</main>"));
});

test("built index.html has the shared header and footer", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, { ANALYTICS_CANISTER_ID: "aaaaa-aa", LANDING_CANISTER_ID: "bbbbb-bb" });
    const built = readFileSync(join(out, "index.html"), "utf8");
    assert.equal(built.split('<header class="shell-header">').length - 1, 1);
    assert.equal(built.split('<footer class="shell-footer">').length - 1, 1);
    assert.ok(built.includes('href="/docs/index.html?canister=aaaaa-aa"'));
    assert.ok(built.includes('href="/dashboard.html?canister=aaaaa-aa"'));
    assert.ok(!built.includes('id="auth-button"'));
    assert.ok(!built.includes("aria-current"));
    assert.ok(!built.includes("shell:"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
