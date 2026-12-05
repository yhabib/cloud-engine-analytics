import test from "node:test";
import assert from "node:assert/strict";
import { Html } from "../ui/html.js";
import { readFileSync } from "node:fs";
import { opensAddSite, renderSection, renderTable, shareLink, validateCreate, createSite, removeSite, setPublic, saveOrigins, deleteData, canConfirm, renderEditDialog, renderPatternsDialog, savePathPatterns, renderDeleteDataDialog, renderDialogContent } from "./sites.js";

function mockCtx(sites = [], failOn = null) {
  const calls = [];
  const rec = (name) => async (...args) => {
    calls.push([name, ...args]);
    if (failOn === name) throw new Error(`${name} failed`);
  };
  return {
    calls,
    sites: () => sites,
    refreshSites: rec("refreshSites"),
    notify: (t) => calls.push(["notify", t]),
    client: { addSite: rec("addSite"), removeSite: rec("removeSite"), deleteSiteData: rec("deleteSiteData"), setSitePublic: rec("setSitePublic"), setPathPatterns: rec("setPathPatterns") },
  };
}

test("section starts with the Sites heading", () => {
  assert.ok(String(renderSection()).startsWith('<h2 class="settings__heading">Sites</h2>'));
  assert.match(String(renderSection()), /<h3 class="card__title">Add a site<\/h3>/);
  assert.match(String(renderSection()), /data-list-error/);
});

test("table has one row per site with switch, edit button and menu", () => {
  const html = String(renderTable([
    { id: "a<b", origins: ["https://x.com", "http://y.com"], isPublic: true },
    { id: "c", origins: ["https://z.com"], isPublic: false },
  ], { busy: new Set(["c"]) }));
  assert.equal(html.match(/<tr data-site=/g).length, 2);
  assert.match(html, /<code>a&lt;b<\/code>/);
  assert.doesNotMatch(html, /a<b/);
  assert.match(html, /https:\/\/x\.com<br>http:\/\/y\.com/);
  assert.equal(html.match(/role="switch"/g).length, 2);
  assert.equal(html.match(/ checked/g).length, 1);
  assert.match(html, /data-public="a&lt;b"[^>]* checked/);
  assert.match(html, /data-public="c"[^>]*disabled/);
  assert.doesNotMatch(html, /data-public="a&lt;b"[^>]*disabled/);
  assert.equal(html.match(/button--ghost button--sm" data-edit=/g).length, 2);
  assert.equal(html.match(/data-menu-action="delete-data"/g).length, 2);
  assert.equal(html.match(/data-menu-action="remove"/g).length, 2);
  assert.equal(html.match(/menu__item--danger/g).length, 4);
  assert.equal(html.match(/data-menu-action=/g).length, 4);
  assert.match(html, /aria-label="Actions for c"/);
});

test("setPublic success refreshes and notifies", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await setPublic(ctx, "s", true), { id: "s" });
  assert.deepEqual(ctx.calls, [["setSitePublic", "s", true], ["refreshSites"], ["notify", "s is now public."]]);
  const ctx2 = mockCtx();
  await setPublic(ctx2, "s", false);
  assert.deepEqual(ctx2.calls[2], ["notify", "s is now private."]);
});

test("setPublic failure returns the error", async () => {
  const ctx = mockCtx([], "setSitePublic");
  assert.deepEqual(await setPublic(ctx, "s", true), { error: "setSitePublic failed" });
  assert.deepEqual(ctx.calls.map((c) => c[0]), ["setSitePublic"]);
});

test("saveOrigins validates without calling the client", async () => {
  const ctx = mockCtx();
  assert.match((await saveOrigins(ctx, "s", "https://a.com nope")).error, /^Invalid origins: nope/);
  assert.equal((await saveOrigins(ctx, "s", " \n")).error, "A site needs at least one origin.");
  assert.deepEqual(ctx.calls, []);
});

test("saveOrigins success and failure", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await saveOrigins(ctx, "s", "https://a.com\nhttps://b.com"), { id: "s" });
  assert.deepEqual(ctx.calls, [["addSite", "s", ["https://a.com", "https://b.com"]], ["refreshSites"], ["notify", "Origins of s saved."]]);
  const bad = mockCtx([], "addSite");
  assert.deepEqual(await saveOrigins(bad, "s", "https://a.com"), { error: "addSite failed" });
});

test("deleteData success and failure", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await deleteData(ctx, "s"), { id: "s" });
  assert.deepEqual(ctx.calls, [["deleteSiteData", "s"], ["notify", "All data of s deleted."]]);
  const bad = mockCtx([], "deleteSiteData");
  assert.deepEqual(await deleteData(bad, "s"), { error: "deleteSiteData failed" });
  assert.deepEqual(bad.calls, [["deleteSiteData", "s"]]);
});

test("canConfirm needs an exact untrimmed match", () => {
  assert.equal(canConfirm("abc", "abc"), true);
  assert.equal(canConfirm("abc ", "abc"), false);
  assert.equal(canConfirm("ABC", "abc"), false);
  assert.equal(canConfirm("", ""), false);
});

test("table empty state", () => {
  assert.match(String(renderTable([])), /No sites yet\./);
});

test("create validation errors", () => {
  const sites = [{ id: "taken", origins: [], isPublic: false }];
  const idMsg = "A site ID is 1-64 characters of a-z, 0-9 and -.";
  assert.equal(validateCreate("Bad ID", "https://a.com", sites).error, idMsg);
  assert.equal(validateCreate("", "https://a.com", sites).error, idMsg);
  assert.equal(validateCreate("taken", "https://a.com", sites).error, "A site with this ID already exists.");
  const bad = validateCreate("ok", "https://a.com ftp://b.com nope", sites).error;
  assert.match(bad, /ftp:\/\/b\.com/);
  assert.match(bad, /nope/);
  assert.equal(validateCreate("ok", "  \n ", sites).error, "A site needs at least one origin.");
});

test("successful create normalizes origins, refreshes, notifies", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await createSite(ctx, "my-site", "HTTPS://A.com/\nhttps://a.com"), { id: "my-site" });
  assert.deepEqual(ctx.calls, [
    ["addSite", "my-site", ["https://a.com"]],
    ["refreshSites"],
    ["notify", "Site my-site created."],
  ]);
});

test("invalid create does not call the client", async () => {
  const ctx = mockCtx();
  assert.ok((await createSite(ctx, "", "")).error);
  assert.deepEqual(ctx.calls, []);
});

test("create shows client error and does not refresh", async () => {
  const ctx = mockCtx([], "addSite");
  assert.deepEqual(await createSite(ctx, "s", "https://a.com"), { error: "addSite failed" });
  assert.deepEqual(ctx.calls.map((c) => c[0]), ["addSite"]);
});

test("remove only calls removeSite, refresh and notify", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await removeSite(ctx, "s"), { id: "s" });
  assert.deepEqual(ctx.calls, [["removeSite", "s"], ["refreshSites"], ["notify", "Site s removed."]]);
});

test("remove error is returned and stops the sequence", async () => {
  const ctx = mockCtx([], "removeSite");
  assert.deepEqual(await removeSite(ctx, "s"), { error: "removeSite failed" });
  assert.deepEqual(ctx.calls.map((c) => c[0]), ["removeSite"]);
});

test("remove dialog says the data is deleted and asks for the typed id", () => {
  const html = String(renderDialogContent("a<b"));
  assert.ok(html.includes("This also deletes all data of this site"));
  assert.ok(html.includes("data-typed"));
  assert.ok(html.includes("a&lt;b"));
  assert.ok(!html.includes("a<b"));
  assert.match(html, /data-confirm disabled/);
  assert.ok(!html.includes("data-delete-data"));
  assert.ok(!html.includes('type="checkbox"'));
});

const addSiteLinks = JSON.parse(readFileSync(new URL("./fixtures/add-site-links.json", import.meta.url), "utf8"));

test("add-site links open the add form", () => {
  for (const { canister, href } of addSiteLinks) {
    const url = new URL(href, "https://x.icp.net");
    assert.equal(url.pathname, "/settings");
    assert.equal(opensAddSite(url.hash), true);
    assert.equal(url.searchParams.get("canister"), canister);
  }
});

test("opensAddSite only accepts exactly #add-site", () => {
  for (const h of ["", "#", "#owners", "#add-site-x"]) assert.equal(opensAddSite(h), false);
});

test("the add form card has id add-site and holds the site id input", () => {
  const html = String(renderSection());
  const start = html.indexOf('<div class="card" id="add-site">');
  assert.ok(start >= 0);
  const card = html.slice(start, html.indexOf("<dialog"));
  assert.ok(card.includes("Add a site"));
  assert.ok(card.includes('id="site-id-input"'));
});

test("site renderers return Html and escape site ids and origins", () => {
  const value = "<img src=x onerror=alert(1)>";
  const escaped = "&lt;img src=x onerror=alert(1)&gt;";
  const site = { id: value, origins: ["https://example.com", value] };
  assert.ok(renderSection() instanceof Html);
  assert.ok(renderTable([]) instanceof Html);
  const table = renderTable([site]);
  const edit = renderEditDialog(site);
  for (const result of [table, edit, renderDeleteDataDialog(value), renderDialogContent(value)]) {
    assert.ok(result instanceof Html);
    assert.ok(String(result).includes(escaped));
    assert.doesNotMatch(String(result), /<img/);
  }
  assert.ok(String(table).includes(`data-site="${escaped}"`));
  assert.ok(String(table).includes(`<td>https://example.com<br>${escaped}</td>`));
  assert.ok(String(edit).includes(`https://example.com\n${escaped}</textarea>`));
});

const shareLinks = JSON.parse(readFileSync(new URL("./fixtures/share-links.json", import.meta.url), "utf8"));

test("shareLink matches every share-links fixture row", () => {
  for (const row of shareLinks) {
    assert.equal(shareLink(row.site, { origin: row.origin, canister: row.canister ?? undefined }), row.url);
  }
  assert.equal(shareLink("landing", { origin: "https://abc.icp0.io", canister: "" }), "https://abc.icp0.io/sites/landing");
});

test("public hint appears once when there are sites and not when empty", () => {
  const empty = String(renderTable([]));
  assert.doesNotMatch(empty, /public-hint/);
  assert.doesNotMatch(empty, /Anyone with the link can read the stats\./);

  const html = String(renderTable([
    { id: "one", origins: ["https://one.example"], isPublic: true },
    { id: "two", origins: ["https://two.example"], isPublic: false },
  ], { origin: "https://abc.icp0.io" }));
  assert.equal(html.match(/<p class="field__hint" id="public-hint">Anyone with the link can read the stats\.<\/p>/g).length, 1);
  assert.ok(html.indexOf('id="public-hint"') < html.indexOf('<div class="table-wrap">'));
  assert.equal(html.match(/aria-describedby="public-hint"/g).length, 2);
});

test("public site row renders share link and copy button, private row does not", () => {
  const sites = [
    { id: "pub-site", origins: ["https://pub.example"], isPublic: true },
    { id: "priv-site", origins: ["https://priv.example"], isPublic: false },
  ];

  const withoutCanister = String(renderTable(sites, { origin: "https://abc.icp0.io" }));
  assert.match(
    withoutCanister,
    /<code class="sites__link" id="share-link-pub-site">https:\/\/abc\.icp0\.io\/sites\/pub-site<\/code><button type="button" class="button button--ghost button--sm" data-copy="share-link-pub-site" aria-describedby="share-link-pub-site">Copy<\/button>/,
  );
  assert.doesNotMatch(withoutCanister, /share-link-priv-site/);
  assert.equal(withoutCanister.match(/data-copy=/g).length, 1);

  const withCanister = String(renderTable(sites, {
    origin: "http://localhost:8000",
    canister: "rrkah-fqaaa-aaaaa-aaaaq-cai",
  }));
  assert.match(
    withCanister,
    /<code class="sites__link" id="share-link-pub-site">http:\/\/localhost:8000\/sites\/pub-site\?canister=rrkah-fqaaa-aaaaa-aaaaq-cai<\/code><button type="button" class="button button--ghost button--sm" data-copy="share-link-pub-site" aria-describedby="share-link-pub-site">Copy<\/button>/,
  );
});

test("public site id needing escaping is escaped in id, data-copy and link", () => {
  const html = String(renderTable([
    { id: 'a<"b', origins: ["https://x.com"], isPublic: true },
  ], { origin: "https://abc.icp0.io" }));
  const escaped = "a&lt;&quot;b";
  assert.ok(html.includes(`id="share-link-${escaped}"`));
  assert.ok(html.includes(`data-copy="share-link-${escaped}"`));
  assert.ok(html.includes(`aria-describedby="share-link-${escaped}"`));
  assert.ok(html.includes(`>https://abc.icp0.io/sites/${escaped}</code>`));
  assert.doesNotMatch(html, /a<"b/);
});

test("table shows path patterns escaped, one per line, or a muted None", () => {
  const html = String(renderTable([
    { id: "a", origins: ["https://x.com"], isPublic: false, pathPatterns: ["/p/:id", "/u/<:x>"] },
    { id: "b", origins: ["https://y.com"], isPublic: false, pathPatterns: [] },
  ]));
  assert.match(html, /<th>Path patterns<\/th>/);
  assert.match(html, /<code>\/p\/:id<\/code><br><code>\/u\/&lt;:x&gt;<\/code>/);
  assert.doesNotMatch(html, /<:x>/);
  assert.equal(html.match(/<span class="sites__none">None<\/span>/g).length, 1);
  assert.equal(html.match(/data-edit-patterns="/g).length, 2);
  assert.match(html, /button--ghost button--sm" data-edit-patterns="a">Edit path patterns<\/button>/);
});

test("patterns dialog content", () => {
  const html = String(renderPatternsDialog({ id: 'a<b', pathPatterns: ["/p/:id", "/q/:x"] }));
  assert.match(html, /Path patterns of a&lt;b<\/h3>/);
  assert.match(html, /<textarea class="input" id="edit-patterns-input" rows="4">\/p\/:id\n\/q\/:x<\/textarea>/);
  assert.match(html, /One pattern per line, like \/proposal\/:id\. A segment that starts with : matches any one segment, and matching paths are stored as the pattern\. Applies to new page views only\./);
  assert.match(html, /data-dialog-error/);
  assert.match(html, /data-cancel>Cancel/);
  assert.match(html, /data-confirm>Save/);
  assert.match(String(renderPatternsDialog({ id: "x" })), /rows="4"><\/textarea>/);
});

test("savePathPatterns rejects invalid input without calling the client", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await savePathPatterns(ctx, "s", "/a/:id /b nope"), { error: "Invalid path patterns: /b, nope" });
  const many = Array.from({ length: 51 }, (_, i) => `/p${i}/:id`).join("\n");
  assert.deepEqual(await savePathPatterns(ctx, "s", many), { error: "At most 50 path patterns." });
  assert.deepEqual(ctx.calls, []);
});

test("savePathPatterns success, trap text and clearing", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await savePathPatterns(ctx, "s", "/a/:id, /b/:x\n/a/:id"), { id: "s" });
  assert.deepEqual(ctx.calls, [["setPathPatterns", "s", ["/a/:id", "/b/:x"]], ["refreshSites"], ["notify", "Path patterns of s saved."]]);
  const bad = mockCtx([], "setPathPatterns");
  assert.deepEqual(await savePathPatterns(bad, "s", "/a/:id"), { error: "setPathPatterns failed" });
  assert.deepEqual(bad.calls.map((c) => c[0]), ["setPathPatterns"]);
  const clear = mockCtx();
  assert.deepEqual(await savePathPatterns(clear, "s", " \n"), { id: "s" });
  assert.deepEqual(clear.calls[0], ["setPathPatterns", "s", []]);
});
