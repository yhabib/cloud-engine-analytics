import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";
import { build } from "./build.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "dashboard.html"), "utf8");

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
  assert.match(html, /<a class="dash-brand" href="\/index\.html\?canister=%ANALYTICS_ID%"><img src="\/icon\.svg" width="28" height="28" alt="" \/>Analytics<\/a>/);
  assert.match(html, /id="settings-link" href="\/settings\.html\?canister=%ANALYTICS_ID%">Settings<\/a>/);
  assert.match(html, /aria-current="page">Dashboard<\/a>/);
  assert.match(html, /href="\/docs\/index\.html\?canister=%ANALYTICS_ID%" data-canister-link>Docs<\/a>/);
  assert.match(html, /<button type="button" id="help-button" aria-label="Keyboard shortcuts">\?<\/button>/);
});

test("has the upper part, h1, plot, axis and report", () => {
  assert.match(html, /<div class="dash-sky">/);
  assert.match(html, /<h1 class="say-h1" id="say">/);
  assert.match(html, /<div id="plot"/);
  assert.match(html, /<div id="axis"/);
  assert.match(html, /<div id="report" aria-live="polite">/);
  assert.match(html, /id="message" role="status"/);
  assert.ok(html.indexOf('id="plot"') < html.indexOf('id="axis"'));
  assert.ok(html.indexOf("</div>\n    <div class=\"dash-wrap\">\n      <div id=\"axis\"") > 0);
});

test("has the hidden legend between the sentence and the plot", () => {
  assert.match(html, /<div class="plot-legend" id="legend" hidden>/);
  assert.match(html, /<i class="plot-legend-mark" aria-hidden="true"><\/i>/);
  assert.match(html, /<span class="plot-legend-item" id="legend-prior"><i class="plot-legend-mark" aria-hidden="true"><\/i><span id="legend-before">/);
  assert.match(html, /<span class="plot-live" id="live" hidden><i class="plot-live-dot" aria-hidden="true"><\/i><span class="plot-live-count" id="live-count">0<\/span> here now<\/span>/);
  assert.ok(html.indexOf('id="legend-prior"') < html.indexOf('id="live"'));
  assert.ok(html.indexOf('id="legend"') < html.indexOf('id="live"'));
  assert.ok(html.indexOf('id="say"') < html.indexOf('id="legend"'));
  assert.ok(html.indexOf('id="legend"') < html.indexOf('id="plot"'));
});

test("has the footer marker at the end", () => {
  assert.match(html, /<\/main>\s*\n\s*<!-- shell:footer -->/);
});

test("built page has one auth button, no shell header, the footer and the settings link", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    const built = readFileSync(join(dir, "dashboard.html"), "utf8");
    assert.equal([...built.matchAll(/id="auth-button"/g)].length, 1);
    assert.doesNotMatch(built, /shell-header/);
    assert.match(built, /<footer class="shell-footer">/);
    assert.match(built, /id="settings-link" href="\/settings\.html\?canister=aaaaa-bbbbb-ccccc-ddddd-cai"/);
    assert.match(built, /<body class="dash">/);
    assert.match(built, /id="legend" hidden>/);
    assert.match(built, /id="legend-before"/);
    assert.match(built, /id="live"/);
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
