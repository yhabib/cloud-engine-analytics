import test from "node:test";
import assert from "node:assert/strict";
import {
  pickSelection, reconcile, mount, renderHtml, validateOrigins, saveOrigins, changeVisibility, NO_ORIGINS,
} from "./site-settings.js";

const SITES = [
  { id: "blog", origins: ["https://blog.com", "https://www.blog.com"], isPublic: true },
  { id: "shop", origins: ["https://shop.com"], isPublic: false },
];

function mockCtx({ fail } = {}) {
  const calls = [];
  const ctx = {
    calls,
    client: {
      async addSite(id, origins) { calls.push(["addSite", id, origins]); if (fail) throw new Error(fail); },
      async setSitePublic(id, p) { calls.push(["setSitePublic", id, p]); if (fail) throw new Error(fail); },
    },
    async refreshSites() { calls.push(["refreshSites"]); return SITES; },
    notify(t) { calls.push(["notify", t]); },
  };
  return ctx;
}

test("renders a public site", () => {
  const html = renderHtml(SITES, { selectedId: "blog" });
  assert.match(html, /Site settings/);
  assert.match(html, /<option value="blog" selected>/);
  assert.match(html, />https:\/\/blog.com\nhttps:\/\/www.blog.com<\/textarea>/);
  assert.match(html, /value="public" data-role="visibility" checked/);
  assert.doesNotMatch(html, /value="private" data-role="visibility" checked/);
  assert.match(html, /Public: anyone can see the stats on the dashboard/);
  assert.match(html, /Private: only owners can see the stats/);
});

test("renders a private site, first selected by default", () => {
  assert.match(renderHtml(SITES, { selectedId: "shop" }), /value="private" data-role="visibility" checked/);
  assert.match(renderHtml(SITES, {}), /<option value="blog" selected>/);
});

test("escapes values and shows errors and busy state", () => {
  const sites = [{ id: "a", origins: ["https://x.com/<b>"], isPublic: false }];
  const html = renderHtml(sites, { error: '<img onerror="x">', busy: true, draft: "</textarea><script>" });
  assert.doesNotMatch(html, /<script>|<img|<b>/);
  assert.match(html, /class="settings__error"[^>]*>&lt;img onerror=&quot;x&quot;&gt;/);
  assert.match(html, /&lt;\/textarea&gt;&lt;script&gt;/);
  assert.match(html, /disabled/);
});

test("empty state", () => {
  const html = renderHtml([], {});
  assert.match(html, /No sites yet\./);
  assert.doesNotMatch(html, /<select|<textarea/);
});

test("selection kept across refresh, falls back when gone", () => {
  assert.equal(pickSelection(SITES, "shop"), "shop");
  assert.equal(pickSelection(SITES, "gone"), "blog");
  assert.equal(pickSelection(SITES, null), "blog");
  assert.equal(pickSelection([], "blog"), null);
});

test("origin validation", () => {
  assert.deepEqual(validateOrigins("ftp://x, https://ok.com bad"), { error: "Invalid origins: ftp://x, bad" });
  assert.deepEqual(validateOrigins("  \n "), { error: NO_ORIGINS });
  assert.deepEqual(validateOrigins("HTTPS://A.com/\nhttps://a.com"), { origins: ["https://a.com"] });
});

test("save validates before calling the client", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await saveOrigins(ctx, "blog", ""), { error: NO_ORIGINS });
  assert.deepEqual(ctx.calls, []);
});

test("successful save: addSite, refreshSites, notify", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await saveOrigins(ctx, "blog", "HTTPS://A.com/, https://b.com"), {});
  assert.deepEqual(ctx.calls, [
    ["addSite", "blog", ["https://a.com", "https://b.com"]],
    ["refreshSites"],
    ["notify", "Origins of blog saved."],
  ]);
});

test("failed save returns the error without notifying", async () => {
  const ctx = mockCtx({ fail: "not an owner" });
  assert.deepEqual(await saveOrigins(ctx, "blog", "https://a.com"), { error: "not an owner" });
  assert.ok(!ctx.calls.some((c) => c[0] === "notify"));
});

test("setSitePublic with true and false", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await changeVisibility(ctx, "shop", true), {});
  assert.deepEqual(await changeVisibility(ctx, "blog", false), {});
  assert.deepEqual(ctx.calls, [
    ["setSitePublic", "shop", true], ["refreshSites"], ["notify", "shop is now public."],
    ["setSitePublic", "blog", false], ["refreshSites"], ["notify", "blog is now private."],
  ]);
});

test("failed setSitePublic reports the error; re-render shows the old value", async () => {
  const ctx = mockCtx({ fail: "not an owner" });
  const result = await changeVisibility(ctx, "shop", true);
  assert.deepEqual(result, { error: "not an owner" });
  assert.deepEqual(ctx.calls, [["setSitePublic", "shop", true]]);
  const html = renderHtml(SITES, { selectedId: "shop", error: result.error });
  assert.match(html, /value="private" data-role="visibility" checked/);
  assert.match(html, /not an owner/);
});

test("reconcile drops the draft when the selection changes", () => {
  assert.deepEqual(reconcile(SITES, "shop", "x"), { selectedId: "shop", draft: "x" });
  assert.deepEqual(reconcile(SITES, "gone", "x"), { selectedId: "blog", draft: null });
});

test("mount attaches listeners to a child of root, not root", () => {
  const added = [];
  const wrap = { addEventListener: (t) => added.push(["wrap", t]), querySelector: () => null };
  const root = {
    ownerDocument: { createElement: () => wrap },
    replaceChildren() {},
    addEventListener: (t) => added.push(["root", t]),
  };
  const ctx = { sites: () => SITES, onSites: () => () => {}, client: {}, refreshSites: async () => SITES, notify() {} };
  mount(root, ctx);
  assert.ok(added.length >= 3);
  assert.ok(added.every(([who]) => who === "wrap"));
  assert.match(wrap.innerHTML, /Site settings/);
});
