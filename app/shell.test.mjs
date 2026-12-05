import assert from "node:assert/strict";
import { test } from "node:test";
import { cssRules, hasRawColor, readStyle, tokenNames, usedVars } from "./css-helpers.mjs";
import {
  GITHUB_URL,
  applyShell,
  renderAppHeader,
  renderFooter,
  renderHeader,
  renderTheme,
} from "@cloud-engine-analytics/shared/shell.mjs";
import { carryCanister } from "@cloud-engine-analytics/shared/ui/shell.ts";

const L = { home: "/sites", docs: "https://docs.example/docs/index.html", dashboard: "/sites" };
const links = (h) => h.match(/<a [^>]*>/g);

test("header has brand and nav links", () => {
  const h = renderHeader("landing", L);
  assert.match(h, /class="shell-header__brand" href="\/sites" data-canister-link>cloud-engine-analytics</);
  assert.match(
    h,
    /href="https:\/\/docs\.example\/docs\/index\.html" aria-current|href="https:\/\/docs\.example\/docs\/index\.html">Docs/,
  );
  assert.match(h, /href="\/sites" data-canister-link>Dashboard</);
  assert.ok(!links(h)[1].includes("data-canister-link"));
  const landing = renderHeader("docs", {
    home: "/index.html",
    docs: "/docs/index.html",
    dashboard: "%APP_URL%/sites/landing",
  });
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
  for (const p of ["dashboard", "settings"])
    assert.match(
      renderHeader(p, L),
      /<button type="button" class="button shell-header__auth" id="auth-button" disabled>Sign in<\/button>/,
    );
  for (const p of ["landing", "docs"]) assert.ok(!renderHeader(p, L).includes('id="auth-button"'));
});

test("renderHeader throws on unknown page", () => {
  assert.throws(() => renderHeader("nope", L));
  assert.throws(() => renderHeader("docs"));
  assert.throws(() => renderHeader("docs", { home: "/" }));
});

test("footer has the privacy sentence before the GitHub link", () => {
  const f = renderFooter();
  const note =
    '<span class="shell-footer__note">No cookies. The IP is never stored. The data lives on your engine.</span>';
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
  const els = hrefs.map((h) => ({
    href: h,
    getAttribute() {
      return this.href;
    },
    setAttribute(_, v) {
      this.href = v;
    },
  }));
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
    if (p === "dashboard" || p === "settings")
      assert.ok(h.indexOf("data-theme-toggle") < h.indexOf('id="auth-button"'));
  }
});

const AL = { ...L, settings: "/settings" };
const tagsOf = (h) => [...h.matchAll(/<(a|button|span|div|nav|img)\b[^>]*>/g)].map((m) => m[0]);

test("renderAppHeader on the dashboard keeps the element order", () => {
  const h = renderAppHeader("dashboard", AL);
  assert.ok(h.startsWith('<header class="dash-top">') && h.endsWith("</header>"));
  const at = (s) => h.indexOf(s);
  const order = [
    'class="dash-brand"',
    '<nav class="dash-nav"',
    'class="dash-spacer"',
    "data-theme-toggle",
    'id="help-button"',
    'id="auth-button"',
    'id="help-panel"',
  ];
  for (let i = 1; i < order.length; i++) assert.ok(at(order[i - 1]) > 0 && at(order[i - 1]) < at(order[i]), order[i]);
  const nav = h.match(/<nav[^>]*>(.*?)<\/nav>/)[1];
  assert.ok(
    nav.indexOf(">Dashboard<") < nav.indexOf(">Settings<") && nav.indexOf(">Settings<") < nav.indexOf(">Docs<"),
  );
});

test("renderAppHeader on settings has the same order without help button and panel", () => {
  const h = renderAppHeader("settings", AL);
  assert.ok(!h.includes("help-button") && !h.includes("help-panel"));
  assert.ok(h.indexOf("data-theme-toggle") < h.indexOf('id="auth-button"'));
});

test("renderAppHeader marks only the current page with aria-current", () => {
  for (const [page, label] of [
    ["dashboard", "Dashboard"],
    ["settings", "Settings"],
  ]) {
    const cur = links(renderAppHeader(page, AL)).filter((l) => l.includes("aria-current"));
    assert.equal(cur.length, 1);
    assert.match(cur[0], /aria-current="page">$/);
    const text = renderAppHeader(page, AL).match(/<a [^>]*aria-current="page">([^<]*)</)[1];
    assert.equal(text, label);
  }
});

test("renderAppHeader has one auth button and one theme toggle, on both pages", () => {
  for (const page of ["dashboard", "settings"]) {
    const h = renderAppHeader(page, AL);
    assert.equal(h.match(/id="auth-button"/g).length, 1);
    assert.equal(h.match(/data-theme-toggle/g).length, 1);
    assert.ok(!h.includes("shell-header"));
  }
});

test("renderAppHeader brand reads Analytics with the icon, Docs is not a canister link", () => {
  const h = renderAppHeader("dashboard", AL);
  assert.match(
    h,
    /<a class="dash-brand" href="\/sites" data-canister-link><img src="\/icon\.svg" width="28" height="28" alt="" \/>Analytics<\/a>/,
  );
  assert.match(h, /<a href="https:\/\/docs\.example\/docs\/index\.html">Docs<\/a>/);
  assert.match(h, /<a id="settings-link" href="\/settings" data-canister-link>Settings<\/a>/);
  assert.equal(tagsOf(h).filter((t) => t.includes("data-canister-link")).length, 3);
});

test("renderAppHeader escapes link values", () => {
  const h = renderAppHeader("settings", { home: 'a"b&c', docs: '"><x>', dashboard: "/d&e", settings: '/s"' });
  assert.ok(h.includes('href="a&quot;b&amp;c"') && h.includes("&quot;&gt;&lt;x&gt;") && h.includes('href="/s&quot;"'));
  assert.ok(!h.includes('"><x>"'));
});

test("renderAppHeader throws for an unknown page and for missing links", () => {
  assert.throws(() => renderAppHeader("landing", AL), Error);
  assert.throws(() => renderAppHeader(undefined, AL), Error);
  assert.throws(() => renderAppHeader("dashboard", L), Error);
  assert.throws(() => renderAppHeader("dashboard", undefined), Error);
  for (const k of Object.keys(AL)) assert.throws(() => renderAppHeader("settings", { ...AL, [k]: 1 }), Error);
});

test("applyShell replaces the app-header marker and the old markers", () => {
  const out = applyShell("<!-- shell:app-header settings --><!-- shell:header docs --><!-- shell:footer -->", AL);
  assert.ok(out.includes(renderAppHeader("settings", AL)));
  assert.ok(out.includes(renderHeader("docs", AL)));
  assert.ok(out.includes(renderFooter()));
  assert.ok(!out.includes("<!--"));
  assert.equal(applyShell("<!-- shell:header docs -->", L), renderHeader("docs", L));
  assert.throws(() => applyShell("<!-- shell:app-header docs -->", AL), Error);
});

test("header escapes & \" < ' in link values", () => {
  const h = renderHeader("docs", { ...L, home: `/a?x=1&y="<'` });
  assert.ok(h.includes(`href="/a?x=1&amp;y=&quot;&lt;&#39;"`));
});
