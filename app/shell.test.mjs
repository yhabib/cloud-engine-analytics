import assert from "node:assert/strict";
import { test } from "node:test";
import { cssRules, hasRawColor, readStyle, tokenNames, usedVars } from "./css-helpers.mjs";
import { GITHUB_URL, applyShell, renderFooter, renderHeader, renderTheme } from "./shell.mjs";
import { carryCanister } from "./ui/shell.js";

const L = { home: "/sites", docs: "https://docs.example/docs/index.html", dashboard: "/sites" };
const links = (h) => h.match(/<a [^>]*>/g);

test("header has brand and nav links", () => {
  const h = renderHeader("landing", L);
  assert.match(h, /class="shell-header__brand" href="\/sites" data-canister-link>cloud-engine-analytics</);
  assert.match(h, /href="https:\/\/docs\.example\/docs\/index\.html" aria-current|href="https:\/\/docs\.example\/docs\/index\.html">Docs/);
  assert.match(h, /href="\/sites" data-canister-link>Dashboard</);
  assert.ok(!links(h)[1].includes("data-canister-link"));
  const landing = renderHeader("docs", { home: "/index.html", docs: "/docs/index.html", dashboard: "%APP_URL%/sites/landing" });
  assert.match(landing, /href="%APP_URL%\/sites\/landing">Dashboard</);
  assert.match(landing, /href="\/index\.html" data-canister-link>cloud/);
});

test("aria-current only on the current page", () => {
  assert.ok(!renderHeader("landing", L).includes("aria-current"));
  assert.ok(!renderHeader("settings", L).includes("aria-current"));
  const docs = links(renderHeader("docs", L)).filter((l) => l.includes("aria-current"));
  assert.equal(docs.length, 1);
  assert.match(docs[0], /docs\/index\.html/);
  const dash = links(renderHeader("dashboard", L)).filter((l) => l.includes("aria-current"));
  assert.equal(dash.length, 1);
  assert.match(dash[0], /href="\/sites"/);
});

test("auth button on dashboard and settings only", () => {
  for (const p of ["dashboard", "settings"]) assert.match(renderHeader(p, L), /<button type="button" class="button shell-header__auth" id="auth-button" disabled>Sign in<\/button>/);
  for (const p of ["landing", "docs"]) assert.ok(!renderHeader(p, L).includes('id="auth-button"'));
});

test("renderHeader throws on unknown page", () => {
  assert.throws(() => renderHeader("nope", L));
  assert.throws(() => renderHeader("docs"));
  assert.throws(() => renderHeader("docs", { home: "/" }));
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
  const out = applyShell(html, L);
  assert.ok(out.includes(renderHeader("docs", L)));
  assert.ok(out.includes(renderFooter()));
  assert.ok(!out.includes("<!--"));
  const plain = "<body>%ANALYTICS_ID% <!-- other --></body>";
  assert.equal(applyShell(plain, L), plain);
  assert.throws(() => applyShell("<!-- shell:header nope -->", L));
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
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), v);
  assert.ok(!hasRawColor(css));
});

test("content width token", () => {
  const root = cssRules(readStyle("tokens")).filter((r) => r.decls["--content-max"] !== undefined);
  assert.equal(root.length, 1);
  assert.equal(root[0].decls["--content-max"], "1100px");
  assert.ok(usedVars(readStyle("page")).has("--content-max"));
  assert.ok(usedVars(readStyle("shell")).has("--content-max"));
});

test("applyShell replaces the theme marker with renderTheme()", () => {
  const out = applyShell("<head><!-- shell:theme --></head>", L);
  assert.equal(out, `<head>${renderTheme()}</head>`);
  assert.ok(!out.includes("<!--"));
});

test("renderHeader has one theme toggle per page, before the auth button", () => {
  for (const p of ["landing", "docs", "dashboard", "settings"]) {
    const h = renderHeader(p, L);
    assert.equal(h.match(/data-theme-toggle/g).length, 1);
    assert.match(h, /<button type="button" class="shell-header__theme" data-theme-toggle><\/button>/);
    if (p === "dashboard" || p === "settings") assert.ok(h.indexOf("data-theme-toggle") < h.indexOf('id="auth-button"'));
  }
});
