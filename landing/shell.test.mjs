import assert from "node:assert/strict";
import { test } from "node:test";
import { renderHtml } from "./build.mjs";
import { hasRawColor, readStyle, tokenNames, usedVars } from "./css-helpers.mjs";
import { GITHUB_URL, applyShell, renderFooter, renderHeader, renderTheme } from "./shell.mjs";
import { carryCanister } from "./ui/shell.js";

const links = (h) => h.match(/<a [^>]*>/g);

test("header has brand and nav links", () => {
  const h = renderHeader("landing");
  assert.match(h, /class="shell-header__brand" href="\/index\.html\?canister=%ANALYTICS_ID%">cloud-engine-analytics</);
  assert.match(h, /href="\/docs\/index\.html\?canister=%ANALYTICS_ID%" data-canister-link/);
  assert.match(h, /href="\/dashboard\.html\?canister=%ANALYTICS_ID%" data-canister-link/);
  assert.ok(!links(h)[0].includes("data-canister-link"));
});

test("aria-current only on the current page", () => {
  assert.ok(!renderHeader("landing").includes("aria-current"));
  assert.ok(!renderHeader("settings").includes("aria-current"));
  const docs = links(renderHeader("docs")).filter((l) => l.includes("aria-current"));
  assert.equal(docs.length, 1);
  assert.match(docs[0], /docs\/index\.html/);
  const dash = links(renderHeader("dashboard")).filter((l) => l.includes("aria-current"));
  assert.equal(dash.length, 1);
  assert.match(dash[0], /dashboard\.html/);
});

test("auth button on dashboard and settings only", () => {
  for (const p of ["dashboard", "settings"]) assert.match(renderHeader(p), /<button type="button" class="button shell-header__auth" id="auth-button" disabled>Sign in<\/button>/);
  for (const p of ["landing", "docs"]) assert.ok(!renderHeader(p).includes('id="auth-button"'));
});

test("renderHeader throws on unknown page", () => {
  assert.throws(() => renderHeader("nope"));
});

test("footer has the privacy sentence before the GitHub link", () => {
  const f = renderFooter();
  const note = '<span class="shell-footer__note">No cookies. The IP is never stored. The data lives on your engine.</span>';
  assert.ok(f.includes(note));
  assert.ok(f.indexOf(note) < f.indexOf('class="shell-footer__link"'));
});

test("footer links to GitHub", () => {
  assert.match(renderFooter(), new RegExp(`href="${GITHUB_URL}" rel="noopener">GitHub</a>`));
});

test("applyShell", () => {
  const html = "<body>\n<!-- shell:header docs -->\n<main></main>\n<!-- shell:footer -->\n</body>";
  const out = applyShell(html);
  assert.ok(out.includes(renderHeader("docs")));
  assert.ok(out.includes(renderFooter()));
  assert.ok(!out.includes("<!--"));
  const plain = "<body>%ANALYTICS_ID% <!-- other --></body>";
  assert.equal(applyShell(plain), plain);
  assert.throws(() => applyShell("<!-- shell:header nope -->"));
});

test("renderHtml fills placeholders in the header", () => {
  const id = "aaaaa-bbbbb-ccccc-ddddd-cai";
  const out = renderHtml("<!-- shell:header docs -->", { ANALYTICS_CANISTER_ID: id });
  assert.ok(out.includes(`canister=${id}`));
  assert.ok(!out.includes("%"));
});

function fakeRoot(hrefs) {
  const els = hrefs.map((h) => ({ href: h, getAttribute() { return this.href; }, setAttribute(_, v) { this.href = v; } }));
  return { els, querySelectorAll: (sel) => (sel === "a[data-canister-link]" ? els : []) };
}

test("carryCanister sets canister, keeps params and hash, trims", () => {
  const r = fakeRoot(["/dashboard.html?canister=old&range=7d#top", "/docs/index.html"]);
  carryCanister(r, "?canister=%20abc-def%20&x=1");
  assert.equal(r.els[0].href, "/dashboard.html?canister=abc-def&range=7d#top");
  assert.equal(r.els[1].href, "/docs/index.html?canister=abc-def");
});

test("carryCanister does nothing without canister", () => {
  for (const s of ["", "?x=1", "?canister=", "?canister=%20%20"]) {
    const r = fakeRoot(["/a.html?canister=old"]);
    carryCanister(r, s);
    assert.equal(r.els[0].href, "/a.html?canister=old");
  }
});

test("shell.css uses tokens only", () => {
  const css = readStyle("shell");
  for (const c of [".shell-header", ".shell-footer", ".shell__inner"]) assert.ok(css.includes(c));
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), v);
  assert.ok(!hasRawColor(css));
});

test("content width token", () => {
  assert.match(readStyle("tokens"), /--content-max:\s*1100px/);
  assert.ok(usedVars(readStyle("page")).has("--content-max"));
  assert.ok(usedVars(readStyle("shell")).has("--content-max"));
});

test("applyShell replaces the theme marker with renderTheme()", () => {
  const out = applyShell("<head><!-- shell:theme --></head>");
  assert.equal(out, `<head>${renderTheme()}</head>`);
  assert.ok(!out.includes("<!--"));
});

test("renderHeader has one theme toggle per page, before the auth button", () => {
  for (const p of ["landing", "docs", "dashboard", "settings"]) {
    const h = renderHeader(p);
    assert.equal(h.match(/data-theme-toggle/g).length, 1);
    assert.match(h, /<button type="button" class="shell-header__theme" data-theme-toggle><\/button>/);
    if (p === "dashboard" || p === "settings") assert.ok(h.indexOf("data-theme-toggle") < h.indexOf('id="auth-button"'));
  }
});
