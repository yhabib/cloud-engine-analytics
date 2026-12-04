import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";
import { build } from "./build.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "index.html"), "utf8");

test("links the stylesheet and loads the bundle as a module", () => {
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css"/);
  assert.match(html, /<script type="module" src="\/dashboard\.js"><\/script>/);
});

test("body class is dash", () => {
  assert.match(html, /<body class="dash">/);
});

test("has the favicon link", () => {
  assert.match(html, /<link rel="icon" href="\/icon\.svg" type="image\/svg\+xml"/);
});

test("theme marker once in head before the stylesheet; theme button sits before the help button", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  assert.ok(html.indexOf("<!-- shell:theme -->") < html.indexOf('rel="stylesheet"'));
  assert.equal(html.match(/data-theme-toggle/g).length, 1);
  assert.match(html, /<button type="button" class="keys-btn" data-theme-toggle><\/button>\s*<button type="button" id="help-button"/);
});

test("has no tracker script, no inline style and no shell header marker", () => {
  assert.doesNotMatch(html, /tracker/);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle=/);
  assert.doesNotMatch(html, /shell:header/);
});

test("has the brand image, the nav and the settings link", () => {
  assert.match(html, /<a class="dash-brand" href="\/sites" data-canister-link><img src="\/icon\.svg" width="28" height="28" alt="" \/>Analytics<\/a>/);
  assert.match(html, /id="settings-link" href="\/settings" data-canister-link>Settings<\/a>/);
  assert.match(html, /aria-current="page">Dashboard<\/a>/);
  assert.match(html, /<a href="\/sites" data-canister-link aria-current="page">/);
  assert.match(html, /<meta name="analytics-canister-id" content="%ANALYTICS_ID%">/);
  assert.match(html, /href="%DOCS_URL%">Docs<\/a>/);
  assert.match(html, /<button type="button" id="help-button" aria-label="Keyboard shortcuts">\?<\/button>/);
});

test("nav toggle button sits right before the nav", () => {
  assert.match(html, /<button type="button" class="dash-nav-toggle" id="nav-toggle" aria-controls="dash-nav" aria-expanded="false" aria-label="Menu">[\s\S]*?<\/button>\s*<nav class="dash-nav" id="dash-nav" aria-label="Main">/);
});

test("900px media block shows the nav behind the toggle", () => {
  const css = readStyle("dashboard");
  const block = css.slice(css.indexOf("@media (max-width: 900px)"));
  assert.match(block, /\.dash \.dash-nav-toggle\[aria-expanded="true"\] \+ \.dash-nav\s*\{[^}]*top: 100%/);
  assert.match(block, /\.dash \.dash-nav-toggle\s*\{[^}]*display: inline-flex/);
  assert.match(css, /\.dash \.dash-nav-toggle\s*\{\s*display: none/);
});

test("has the upper part, h1, plot, axis and report", () => {
  assert.match(html, /<div class="dash-sky">/);
  assert.match(html, /<h1 class="say-h1" id="say">/);
  assert.match(html, /<div id="plot"/);
  assert.match(html, /<div id="axis"/);
  assert.match(html, /<div id="report"><\/div>/);
  assert.doesNotMatch(html, /aria-live/);
  assert.match(html, /id="message" role="status"/);
  assert.ok(html.indexOf('id="plot"') < html.indexOf('id="axis"'));
  assert.ok(html.indexOf("</div>\n    <div class=\"dash-wrap\">\n      <div id=\"axis\"") > 0);
});

test("has the hidden metric row between the sentence and the plot, and no legend or sub line", () => {
  assert.match(html, /<div id="metrics" hidden><\/div>/);
  assert.ok(html.indexOf('id="say"') < html.indexOf('id="metrics"'));
  assert.ok(html.indexOf('id="metrics"') < html.indexOf('id="plot"'));
  assertDropped(html);
});

function assertDropped(page) {
  for (const id of ["sub", "legend"]) assert.doesNotMatch(page, new RegExp(`id="${id}"`));
  assert.doesNotMatch(page, /here now/);
}

test("has the footer marker at the end", () => {
  assert.match(html, /<\/main>\s*\n\s*<!-- shell:footer -->/);
});

test("built page has one auth button, no shell header, the footer and the settings link", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    const built = readFileSync(join(dir, "index.html"), "utf8");
    assert.equal([...built.matchAll(/id="auth-button"/g)].length, 1);
    assert.doesNotMatch(built, /shell-header/);
    assert.match(built, /<footer class="shell-footer">/);
    assert.match(built, /id="settings-link" href="\/settings" data-canister-link/);
    assert.match(built, /<body class="dash">/);
    assert.match(built, /<div id="metrics" hidden><\/div>/);
    assertDropped(built);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("dashboard.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("dashboard");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
  for (const c of ["views", "sessions", "visitors"]) assert.match(css, new RegExp(`chart__line--${c}`));
  assert.doesNotMatch(css, /chart__bar|dashboard-header/);
});

test("dashboard.css themes selection and focus ring", () => {
  const css = readStyle("dashboard");
  assert.match(css, /\.dash ::selection\s*\{[^}]*var\(--dash-accent\)[^}]*var\(--dash-on-accent\)/);
  assert.match(css, /\.dash :focus-visible\s*\{[^}]*2px solid var\(--dash-accent\)[^}]*outline-offset: 3px/);
});

test("has every element main.js looks up by id", () => {
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "dashboard", "main.js"), "utf8");
  const ids = new Set([...main.matchAll(/\$\("([a-z-]+)"\)/g)].map((m) => m[1]));
  assert.ok(ids.size >= 8);
  for (const id of ids) assert.match(html, new RegExp(`id="${id}"`), id);
});

test("index.html has the hidden #live button in .dash-say after the h1", () => {
  assert.match(html, /<div class="dash-say">\s*<h1 class="say-h1" id="say">Dashboard<\/h1>\s*<button type="button" id="live" class="dash-live" hidden><\/button>/);
});

test("live.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("live");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
});

test("main.js live-only render compares sites by content, not identity", () => {
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "dashboard", "main.js"), "utf8");
  const stable = main.match(/const STABLE = \[([^\]]*)\]/)[1];
  assert.doesNotMatch(stable, /"sites"/);
  assert.match(main, /sameSites\(prev\.sites, state\.sites\)/);
});

test("index.html has the hidden #change paragraph in .dash-say after #live and before #metrics", () => {
  assert.match(html, /<div class="dash-say">[\s\S]*id="live"[^>]*><\/button>\s*<p class="say-change" id="change" hidden><\/p>\s*<div id="metrics" hidden><\/div>/);
});

test("index.html has the hidden #chart-caption paragraph after #axis and before #report", () => {
  assert.match(
    html,
    /<p id="chart-caption" class="dash-caption" hidden>Page views per minute in the last 30 minutes, whatever metric is chosen above\.<\/p>/,
  );
  assert.ok(html.indexOf('id="axis"') < html.indexOf('id="chart-caption"'));
  assert.ok(html.indexOf('id="chart-caption"') < html.indexOf('id="report"'));
});

test("dashboard.css styles .dash-caption and hides it when [hidden]", () => {
  const css = readStyle("dashboard");
  assert.match(css, /\.dash \.dash-caption\s*\{/);
  assert.match(css, /\.dash \.dash-caption\[hidden\][^{]*\{[^}]*display:\s*none/);
  assert.equal(hasRawColor(css), false);
});

test("main.js sets #chart-caption visibility from seriesKind with minute", () => {
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "dashboard", "main.js"), "utf8");
  assert.match(main, /\$\("chart-caption"\)/);
  assert.match(main, /caption\.hidden\s*=\s*[^\n;]*seriesKind\([^\n;]*["']minute["']/);
});

test("#report-status is a visually hidden status inside main, before #report", () => {
  assert.match(html, /<p id="report-status" class="visually-hidden" role="status"><\/p>/);
  const at = html.indexOf('id="report-status"');
  assert.ok(html.indexOf("<main") < at);
  assert.ok(at < html.indexOf('id="report"'));
  assert.ok(html.indexOf('id="report"') < html.indexOf("</main>"));
});
