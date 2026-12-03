import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, trackerFile, formatKb } from "./build.mjs";
import { GITHUB_URL } from "../app/shell.mjs";
import { parseParams } from "../app/dashboard/range.js";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const here = dirname(fileURLToPath(import.meta.url));

const html = readFileSync(join(here, "index.html"), "utf8");

test("index.html scripts: one inline theme script, one deferred classic tracker, two modules", () => {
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
  assert.deepEqual(others.map((t) => [attr(t, "type"), attr(t, "src")]), [["module", "/ui/copy.js"], ["module", "/preview.js"]]);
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

const section = (re) => html.match(re)[0];
const takes = () => section(/<section class="land-two" aria-labelledby="take-title">[\s\S]*?<\/section>/);

test("what the script takes: heading, paragraph and five rows", () => {
  const s = takes();
  assert.match(s, /<h2[^>]*>What the script takes from a visitor\.<\/h2>/);
  assert.ok(s.includes("It counts a visit and forgets the person. The canister hashes the IP with a salt that changes each day, and never stores the IP."));
  const rows = [...s.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  assert.equal(rows.length, 5);
  const labels = ["Cookies", "Identifiers kept in the browser", "IP addresses stored", "Companies that receive the data"];
  labels.forEach((l, i) => {
    assert.ok(rows[i].includes(`>${l}</span>`), l);
    assert.match(rows[i], /<span class="land-v">0<\/span>/);
  });
  assert.match(rows[4], /Size of the script<small>gzipped, one request<\/small>/);
  assert.ok(rows[4].includes('<span class="land-v">%TRACKER_KB%<small>kB</small></span>'));
  assert.doesNotMatch(html, /\d\.\d\s*<small>kB/);
});

test("install section: heading, two steps, snippet and Copy button", () => {
  const s = section(/<section class="land-two" id="install"[\s\S]*?<\/section>/);
  assert.match(s, /<h2[^>]*>Two steps, then real numbers\.<\/h2>/);
  assert.ok(s.includes("The canister runs on your engine. Each page view is one small request to it."));
  assert.equal([...s.matchAll(/<ol[\s\S]*?<\/ol>/g)].length, 1);
  assert.deepEqual([...s.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1]), ["Add your site", "Add the script tag"]);
  assert.ok(s.includes('href="/settings.html?canister=%ANALYTICS_ID%"'));
  const code = s.match(/<code id="install-snippet">([\s\S]*?)<\/code>/)[1];
  assert.ok(code.startsWith("&lt;script defer\n"));
  assert.ok(code.includes('src="%LANDING_URL%/tracker.js"'));
  assert.ok(code.includes('data-site-id="<em>your-site</em>"'));
  assert.ok(code.includes('data-canister-url="https://<em>your-canister-id</em>.icp.net"'));
  assert.ok(code.endsWith("&lt;/script&gt;"));
  assert.match(s, /<button type="button" class="land-copy" data-copy="install-snippet"[^>]*>Copy<\/button>/);
});

test("what you can read: four groups, twelve plus items", () => {
  const s = section(/<div class="land-strip">[\s\S]*?<\/div>\n<\/section>/);
  assert.match(html, /<h2[^>]*>What you can read\.<\/h2>/);
  assert.deepEqual([...s.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1]), ["Traffic", "Content", "Sources", "Audience"]);
  assert.equal([...s.matchAll(/<li>/g)].length, 14);
  assert.ok(s.includes("<li>Device types</li>"));
  assert.ok(!s.includes("Screen sizes"));
});

test("what it cannot do: three limits", () => {
  const s = section(/<div class="land-limits">[\s\S]*?<\/div>\n<\/section>/);
  assert.match(html, /<h2[^>]*>What it cannot do\.<\/h2>/);
  assert.deepEqual([...s.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1]), ["Countries are approximate", "Numbers are estimates", "The IP passes through"]);
  assert.equal([...s.matchAll(/<p>/g)].length, 3);
});

test("the sections come in order before the end line", () => {
  const at = ["take-title", "install-title", "read-title", "limits-title", 'class="land-end"'].map((s) => html.indexOf(s));
  assert.deepEqual([...at].sort((x, y) => x - y), at);
  assert.ok(at.every((i) => i > 0));
});

test("index.html has no style element or style attribute", () => {
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle=/i);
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
    assert.ok(css.startsWith(readFileSync(join(here, "../app/styles/tokens.css"), "utf8")));
    assert.ok(css.includes(readFileSync(join(here, "../app/styles/base.css"), "utf8")));
    assert.ok(css.indexOf("box-sizing") > css.indexOf("--control-height"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build works while landing/ui does not exist", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    if (!existsSync(join(here, "../app/ui"))) assert.ok(!existsSync(join(out, "ui")));
    assert.ok(existsSync(join(out, "styles.css")));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});


const SKY_MOUNT = '<div class="preview" id="preview" data-canister="%ANALYTICS_ID%" data-site="landing" hidden></div>';

async function builtIndex() {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, { ANALYTICS_CANISTER_ID: "aaaaa-aa", LANDING_CANISTER_ID: "bbbbb-bb" });
    return readFileSync(join(out, "index.html"), "utf8");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

const count = (h, s) => h.split(s).length - 1;

test("built index.html has one header, one footer, the nav and the theme button", async () => {
  const built = await builtIndex();
  assert.equal(count(built, '<header class="dash-top">'), 1);
  assert.equal(count(built, '<footer class="land-footer">'), 1);
  assert.equal(count(built, "data-theme-toggle"), 1);
  assert.match(built, /<body class="dash land">/);
  const nav = built.match(/<nav class="dash-nav" aria-label="Main">([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]), ["Install", "Docs", "GitHub"]);
  assert.ok(built.includes("Open the dashboard</a>"));
  assert.ok(!built.includes('id="auth-button"'));
  assert.ok(!built.includes("aria-current"));
  assert.ok(!built.includes("shell:"));
  assert.ok(!built.includes("%"));
});

test("hero has the headline, the paragraph and both actions", () => {
  assert.equal(count(html, "<h1"), 1);
  assert.match(html, /<h1[^>]*>Know your visitors\. Keep their data\.<\/h1>/);
  assert.ok(html.includes("<p class=\"land-lede\">Web analytics for apps on a cloud engine. One script tag, no cookies, and the numbers stay in a canister that you own.</p>"));
  assert.match(html, /<a class="dash-pill land-pill-big" href="#install">Add it to your app<\/a>\s*<a class="land-link" href="\/docs\/index\.html\?canister=%ANALYTICS_ID%">Read the docs<\/a>/);
});

test("the traffic mount is the last element of the sky and #install exists", () => {
  assert.ok(html.includes(`${SKY_MOUNT}\n</div></div>\n<div class="dash-wrap">`));
  assert.equal(count(html, 'id="install"'), 1);
  assert.ok(!html.includes("hero__"));
});

test("end line has the heading, the source link and the big pill", () => {
  const end = html.match(/<div class="land-end">([\s\S]*?)<\/div>/)[1];
  assert.match(end, /<h2[^>]*>Open source\. Runs on your engine\.<\/h2>/);
  assert.ok(end.includes(`href="${GITHUB_URL}">View the source</a>`));
  assert.ok(end.includes('href="#install">Add it to your app</a>'));
});

test("built links carry the canister and the site", async () => {
  const built = await builtIndex();
  const hrefs = (re) => [...built.matchAll(re)].map((m) => m[1].replaceAll("&amp;", "&"));
  const dash = hrefs(/href="(\/dashboard\.html\?[^"]*)"/g);
  assert.equal(dash.length, 2);
  const withSite = dash.filter((h) => parseParams(h.split("?")[1]).site === "landing");
  assert.equal(withSite.length, 1);
  for (const h of dash) assert.equal(parseParams(h.slice(h.indexOf("?"))).canister, "aaaaa-aa");
  const docs = hrefs(/href="(\/docs\/index\.html\?[^"]*)"/g);
  assert.ok(docs.length >= 3);
  for (const h of docs) assert.equal(parseParams(h.slice(h.indexOf("?"))).canister, "aaaaa-aa");
  assert.ok(built.includes('href="/index.html?canister=aaaaa-aa"'));
  assert.equal(count(built, `href="${GITHUB_URL}"`), 3);
  assert.equal(count(built, 'href="#install"'), 3);
});

test("landing.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("landing");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
  assert.match(css, /scroll-behavior:\s*smooth/);
  assert.match(css, /prefers-reduced-motion/);
});

test("build fills the gzipped tracker size and the tracker URL in the snippet", async () => {
  const built = await builtIndex();
  const kb = formatKb(gzipSync(readFileSync(trackerFile)).length);
  assert.ok(built.includes(`${kb}<small>kB</small>`));
  assert.ok(built.includes('src="https://bbbbb-bb.icp.net/tracker.js"'));
  assert.ok(!built.includes("%TRACKER_KB%"));
});
