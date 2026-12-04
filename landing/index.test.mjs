import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, trackerFile, formatKb } from "./build.mjs";
import { GITHUB_URL } from "../app/shell.mjs";
import { readStyle, tokenNames, usedVars, hasRawColor, cssRules } from "./css-helpers.mjs";
import { startTags, visibleText } from "../app/html-helpers.mjs";

const here = dirname(fileURLToPath(import.meta.url));

const html = readFileSync(join(here, "index.html"), "utf8");

test("index.html scripts: one inline theme script, one deferred classic tracker, two modules", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  const tags = startTags(html).filter((t) => t.name === "script");
  const classic = tags.filter((t) => t.attrs.type === undefined || t.attrs.type === "text/javascript");
  assert.equal(classic.length, 1);
  assert.equal(classic[0].attrs.src, "/tracker.js");
  assert.notEqual(classic[0].attrs.defer, undefined);
  assert.equal(classic[0].attrs["data-site-id"], "landing");
  assert.equal(classic[0].attrs["data-canister-url"], "%ANALYTICS_URL%");
  const others = tags.filter((t) => !classic.includes(t));
  assert.deepEqual(others.map((t) => [t.attrs.type, t.attrs.src]), [["module", "/ui/copy.js"], ["module", "/preview.js"]]);
});

test("page.css uses only tokens and no raw colour", () => {
  const css = readStyle("page");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});

test("page.css wraps the long snippet", () => {
  const rules = cssRules(readStyle("page")).filter((r) => r.selectors.includes(".snippet--wrap"));
  assert.ok(rules.some((r) => r.decls["white-space"] === "pre-wrap"));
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


const codeText = (h, id) => {
  const m = h.match(new RegExp(`<code\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</code>`));
  assert.ok(m, id);
  return m[1];
};
const codeLines = (h, id) => codeText(h, id).replace(/<\/?em>/g, "").split("\n").map((l) => visibleText(l)).filter(Boolean);

test("install section: commands, snippet and Copy buttons", () => {
  const cmds = codeLines(html, "install-commands");
  for (const line of [
    "git clone %GITHUB_URL%",
    "cd cloud-engine-analytics",
    `git checkout "$(git tag --list 'v*' --sort=-v:refname | head -n 1)"`,
    "icp identity link web <name> --app <engine-console-host>",
    "icp identity default <name>",
    "icp deploy -e ic --subnet <subnet-id>",
  ]) assert.ok(cmds.includes(line), line);
  const owner = visibleText(codeText(html, "install-owner").replace(/<\/?em>/g, ""));
  assert.equal(owner, `icp canister call -e ic analytics add_owner '(principal "<your-principal>")'`);
  const snippet = visibleText(codeText(html, "install-snippet").replace(/<\/?em>/g, ""));
  assert.ok(snippet.includes('src="https://<your-dashboard-id>.icp.net/tracker.js"'));
  assert.ok(snippet.includes('data-canister-url="https://<your-backend-id>.icp.net"'));
  assert.ok(snippet.includes('data-site-id="<your-site-id>"'));
  const tags = startTags(html);
  for (const id of ["install-commands", "install-owner", "install-snippet"]) {
    assert.ok(tags.some((t) => t.name === "code" && t.attrs.id === id), id);
    const buttons = tags.filter((t) => t.name === "button" && t.attrs["data-copy"] === id);
    assert.equal(buttons.length, 1, id);
    assert.ok(String(buttons[0].attrs.class).split(" ").includes("land-copy"));
    assert.equal(buttons[0].attrs.type, "button", id);
  }
});

test("install section: heading, intro, prerequisites, four steps and guidance", () => {
  const m = html.match(/<section\b[^>]*\bid="install"[^>]*>[\s\S]*?<\/section>/);
  assert.ok(m, "#install");
  const tags = startTags(m[0]);
  assert.equal(tags.filter((t) => t.name === "ol").length, 1);
  assert.equal(tags.filter((t) => t.name === "h3").length, 4);
  const text = visibleText(m[0]);
  for (const s of [
    "Four steps, then real numbers.",
    "The app runs on your engine.",
    "You need:",
    "git", "Node.js", "the icp CLI", "the subnet ID",
    "Install the app on your engine",
    "Make yourself an owner",
    "Add your site",
    "Add the script tag",
    "takes a few minutes",
    "engine console",
    '"Open" button',
    '"Check again"',
  ]) assert.ok(text.includes(s), s);
});

test("the snippet never names the landing canister or %LANDING_URL%", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, { ANALYTICS_CANISTER_ID: "aaaaa-aa", LANDING_CANISTER_ID: "bbbbb-bb", APP_CANISTER_ID: "ccccc-cc" });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const code = codeText(built, "install-snippet");
    assert.ok(!code.includes("https://bbbbb-bb.icp.net") && !code.includes("%LANDING_URL%"));
    assert.ok(!html.includes("%LANDING_URL%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("what you can read: four groups, twelve plus items", () => {
  const s = section(/<div class="land-strip">[\s\S]*?<\/div>\n<\/section>/);
  assert.match(html, /<h2[^>]*>What you can read\.<\/h2>/);
  assert.deepEqual([...s.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1]), ["Traffic", "Content", "Sources", "Audience"]);
  assert.equal([...s.matchAll(/<li>/g)].length, 14);
  assert.ok(s.includes("<li>Device types</li>"));
  assert.ok(!s.includes("Screen sizes"));
});

test("what it cannot do: four limits", () => {
  const s = section(/<section aria-labelledby="limits-title">[\s\S]*?<\/section>/);
  assert.match(html, /<h2[^>]*>What it cannot do\.<\/h2>/);
  assert.deepEqual([...s.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1]), ["Countries are approximate", "Numbers are estimates", "The IP passes through", "100000 visitors a day per site"]);
  assert.equal([...s.matchAll(/<p>/g)].length, 4);
  assert.ok(s.includes("at most 100000 distinct visitors per UTC day"));
});

test("who it is for and why: headings and four points", () => {
  assert.match(html, /<section aria-labelledby="for-title">\s*<h2 class="land-h2" id="for-title">[^<]+<\/h2>/);
  assert.ok(html.includes("A cloud engine is a subnet of Internet Computer nodes"));
  const why = section(/<section aria-labelledby="why-title">[\s\S]*?<\/section>/);
  assert.match(why, /<h2[^>]*id="why-title">Why not Plausible or Google Analytics\?<\/h2>/);
  assert.equal([...why.matchAll(/<h3>/g)].length, 4);
  assert.ok(why.includes('href="/docs/index.html#csp-title"'));
});

test("the sections come in order before the end line", () => {
  const at = ["for-title", "why-title", "take-title", "install-title", "read-title", "limits-title", "cost-title", 'class="land-end"'].map((s) => html.indexOf(s));
  assert.deepEqual([...at].sort((x, y) => x - y), at);
  assert.ok(at.every((i) => i > 0));
});

test("cost section states the figure from README.md", () => {
  const readme = readFileSync(join(here, "../README.md"), "utf8");
  const found = [...readme.matchAll(/A page view costs about (\d+(?:\.\d)?) million cycles\./g)];
  assert.equal(found.length, 1);
  const n = found[0][1];
  assert.ok(html.includes(`about ${n} million cycles`));
  assert.ok(html.includes(`about ${n} trillion cycles`));
});

test("index.html has no style element or style attribute", () => {
  const tags = startTags(html);
  assert.equal(tags.filter((t) => t.name === "style").length, 0);
  assert.equal(tags.filter((t) => t.attrs.style !== undefined).length, 0);
});

test("build fills the canister URLs", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, { ANALYTICS_CANISTER_ID: "aaaaa-aa", LANDING_CANISTER_ID: "bbbbb-bb" });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const tags = startTags(built);
    assert.equal(tags.find((t) => t.name === "script" && t.attrs["data-site-id"] === "landing").attrs["data-canister-url"], "https://aaaaa-aa.icp.net");
    assert.ok(!built.includes("%"));
    const hrefs = tags.filter((t) => t.name === "a").map((t) => t.attrs.href);
    assert.ok(hrefs.includes("/index.html") && !built.includes("/dashboard.html"));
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
      const mount = startTags(built).find((t) => t.attrs.id === "preview");
      assert.equal(mount.attrs["data-canister"], want);
      assert.equal(mount.attrs["data-site"], "landing");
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
    const tracker = startTags(built).find((t) => t.name === "script" && t.attrs["data-site-id"] === "landing");
    assert.equal(tracker.attrs["data-canister-url"], "");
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
  const tags = startTags(built);
  const body = tags.filter((t) => t.name === "body");
  assert.equal(body.length, 1);
  const bodyClasses = String(body[0].attrs.class).split(" ");
  assert.ok(bodyClasses.includes("dash") && bodyClasses.includes("land"));
  assert.equal(tags.filter((t) => t.name === "header").length, 1);
  assert.equal(tags.filter((t) => t.name === "footer").length, 1);
  assert.equal(tags.filter((t) => t.attrs["data-theme-toggle"] !== undefined).length, 1);
  const nav = built.match(/<nav class="dash-nav" aria-label="Main">([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]), ["Install", "Docs", "GitHub"]);
  assert.ok(built.includes("See the live demo</a>"));
  assert.ok(!built.includes("Open the dashboard"));
  assert.ok(!built.includes('id="auth-button"'));
  assert.ok(!built.includes("aria-current"));
  assert.ok(!built.includes("shell:"));
  assert.ok(!built.includes("%"));
});

test("hero has the headline, the paragraph and both actions", () => {
  assert.equal(count(html, "<h1"), 1);
  assert.match(html, /<h1[^>]*>Know your visitors\. Keep their data\.<\/h1>/);
  assert.ok(html.includes("<p class=\"land-lede\">Web analytics for apps on a cloud engine. One script tag, no cookies, and the numbers stay in a canister that you own.</p>"));
  assert.match(html, /<a class="dash-pill land-pill-big" href="#install">Add it to your app<\/a>\s*<a class="land-link" href="\/docs\/index\.html">Read the docs<\/a>/);
});

test("the traffic mount is the last element of the sky and #install exists", () => {
  assert.ok(html.includes(`${SKY_MOUNT}\n</div></div>\n<div class="dash-wrap">`));
  assert.equal(count(html, 'id="install"'), 1);
  assert.ok(!html.includes("hero__"));
});

test("end line has the heading, the source link and the big pill", () => {
  const end = html.match(/<div class="land-end">([\s\S]*?)<\/div>/)[1];
  assert.match(end, /<h2[^>]*>Open source\. Runs on your engine\.<\/h2>/);
  assert.ok(end.includes(`href="%GITHUB_URL%">View the source</a>`));
  assert.ok(end.includes('href="#install">Add it to your app</a>'));
});

test("built links go to the app and carry no canister", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, { ANALYTICS_CANISTER_ID: "aaaaa-aa", APP_CANISTER_ID: "ccccc-cc" });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const hrefs = startTags(built).filter((t) => t.name === "a").map((t) => t.attrs.href);
    const hrefCount = (h) => hrefs.filter((x) => x === h).length;
    assert.equal(hrefCount("https://ccccc-cc.icp.net/sites/landing"), 2);
    assert.ok(!built.includes("?canister="));
    assert.ok(hrefs.includes("/index.html"));
    assert.equal(hrefCount("/docs/index.html"), 3);
    assert.equal(hrefCount("/docs/index.html#csp-title"), 1);
    assert.equal(hrefCount(GITHUB_URL), 3);
    assert.ok(codeLines(built, "install-commands").includes(`git clone ${GITHUB_URL}`));
    assert.equal(hrefCount("#install"), 3);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("landing.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("landing");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(css);
  assert.ok(rules.some((r) => r.decls["scroll-behavior"] === "smooth"));
  assert.ok(rules.some((r) => r.media?.includes("prefers-reduced-motion")));
});

test("build fills the gzipped tracker size and keeps the dashboard tracker URL in the snippet", async () => {
  const built = await builtIndex();
  const kb = formatKb(gzipSync(readFileSync(trackerFile)).length);
  assert.ok(built.includes(`${kb}<small>kB</small>`));
  assert.ok(visibleText(codeText(built, "install-snippet").replace(/<\/?em>/g, "")).includes('src="https://<your-dashboard-id>.icp.net/tracker.js"'));
  assert.ok(!built.includes("https://bbbbb-bb.icp.net/tracker.js"));
  assert.ok(!built.includes("%TRACKER_KB%"));
});
