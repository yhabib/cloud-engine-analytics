import test from "node:test";
import assert from "node:assert/strict";
import { renderTable, validateCreate, createSite, removeSite } from "./sites.js";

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
    client: { addSite: rec("addSite"), removeSite: rec("removeSite"), deleteSiteData: rec("deleteSiteData") },
  };
}

test("table lists sites and escapes values", () => {
  const html = renderTable([
    { id: "a<b", origins: ["https://x.com", "http://y.com"], isPublic: true },
    { id: "c", origins: ["https://z.com"], isPublic: false },
  ]);
  assert.match(html, /a&lt;b/);
  assert.doesNotMatch(html, /a<b/);
  assert.match(html, /https:\/\/x\.com, http:\/\/y\.com/);
  assert.match(html, /Public/);
  assert.match(html, /Private/);
  assert.match(html, /button--danger button--sm/);
});

test("table empty state", () => {
  assert.match(renderTable([]), /No sites yet\./);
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

test("remove without deleting data", async () => {
  const ctx = mockCtx();
  assert.deepEqual(await removeSite(ctx, "s", false), { id: "s" });
  assert.deepEqual(ctx.calls, [["removeSite", "s"], ["refreshSites"], ["notify", "Site s removed."]]);
});

test("remove with data deletes data first", async () => {
  const ctx = mockCtx();
  await removeSite(ctx, "s", true);
  assert.deepEqual(ctx.calls, [["deleteSiteData", "s"], ["removeSite", "s"], ["refreshSites"], ["notify", "Site s removed."]]);
});

test("remove error is returned and stops the sequence", async () => {
  const ctx = mockCtx([], "deleteSiteData");
  assert.deepEqual(await removeSite(ctx, "s", true), { error: "deleteSiteData failed" });
  assert.deepEqual(ctx.calls.map((c) => c[0]), ["deleteSiteData"]);
});
