import test from "node:test";
import assert from "node:assert/strict";
import { createController } from "./controller.js";

const CANISTER = "aaaaa-aa";
const TODAY = 20000;
const base = `?canister=${CANISTER}`;

function setup({ signedIn = false, search = base, sites = ["a", "b"], publicSites = ["p"], stats, listSites } = {}) {
  const calls = [];
  const renders = [];
  const urls = [];
  const auth = {
    signedIn,
    isAuthenticated: () => auth.signedIn,
    identity: () => (auth.signedIn ? { id: 1 } : null),
    principal: () => (auth.signedIn ? "prin-1" : null),
    login: async () => { auth.signedIn = true; },
    logout: async () => { auth.signedIn = false; },
  };
  const client = {
    stats: stats ?? (async (site, from, to) => { calls.push(["stats", site, from, to]); return { site, from, to, total: { views: 1, sessions: 1, visitors: 1 }, days: [] }; }),
    listSites: listSites ?? (async () => { calls.push(["listSites"]); return sites.map((id) => ({ id, origins: [], isPublic: false })); }),
    listPublicSites: async () => { calls.push(["listPublicSites"]); return publicSites; },
  };
  const opts = { identity: undefined };
  const c = createController({
    createClient: (o) => { calls.push(["createClient", o.identity ?? null]); return client; },
    createAuth: async () => auth,
    search,
    setSearch: (s) => urls.push(s),
    todayDay: () => TODAY,
    render: (s) => renders.push(s),
  });
  return { c, calls, renders, urls, auth, opts, last: () => renders.at(-1) };
}
const names = (calls) => calls.map((x) => x[0]);

test("anonymous start uses listPublicSites and never listSites", async () => {
  const t = setup();
  await t.c.start();
  assert.ok(names(t.calls).includes("listPublicSites"));
  assert.ok(!names(t.calls).includes("listSites"));
  assert.equal(t.last().site, "p");
  assert.equal(t.last().busy, false);
});

test("signed-in start uses listSites with the identity", async () => {
  const t = setup({ signedIn: true });
  await t.c.start();
  assert.deepEqual(t.calls[0], ["createClient", { id: 1 }]);
  assert.ok(!names(t.calls).includes("listPublicSites"));
  assert.deepEqual(t.last().sites, ["a", "b"]);
  assert.equal(t.last().site, "a");
});

test("site and range come from the URL and are written back after a change", async () => {
  const t = setup({ signedIn: true, search: `${base}&site=b&range=7d` });
  await t.c.start();
  assert.equal(t.last().site, "b");
  assert.equal(t.last().range, "7d");
  await t.c.selectRange("12m");
  assert.deepEqual(t.urls.at(-1) && new URLSearchParams(t.urls.at(-1)).get("range"), "12m");
  assert.equal(new URLSearchParams(t.urls.at(-1)).get("site"), "b");
  await t.c.selectSite("a");
  const q = new URLSearchParams(t.urls.at(-1));
  assert.equal(q.get("site"), "a");
  assert.equal(q.get("canister"), CANISTER);
});

test("a URL site that is not listed is still tried", async () => {
  const t = setup({ search: `${base}&site=hidden` });
  await t.c.start();
  assert.deepEqual(t.calls.find((x) => x[0] === "stats").slice(0, 2), ["stats", "hidden"]);
  assert.ok(t.last().sites.includes("hidden"));
});

test("from/to for each range", async () => {
  for (const [range, span] of [["7d", 6], ["30d", 29], ["12m", 364]]) {
    const t = setup({ search: `${base}&range=${range}` });
    await t.c.start();
    assert.deepEqual(t.calls.find((x) => x[0] === "stats"), ["stats", "p", TODAY - span, TODAY]);
  }
});

test("loading is rendered before the report", async () => {
  const t = setup();
  await t.c.start();
  const html = t.renders.map((r) => r.html);
  const li = html.findIndex((h) => h.includes("aria-busy"));
  const ri = html.findIndex((h) => h.includes("dashboard__tiles"));
  assert.ok(li >= 0 && ri > li);
});

test("no site: empty with a sign-in hint when anonymous", async () => {
  const t = setup({ publicSites: [] });
  await t.c.start();
  assert.match(t.last().html, /Sign in/);
  assert.ok(!names(t.calls).includes("stats"));
});

test("an error then Retry succeeds", async () => {
  let n = 0;
  const t = setup({ stats: async (site, from, to) => { if (n++ === 0) throw new Error("boom"); return { site, from, to, total: {}, days: [] }; } });
  await t.c.start();
  assert.match(t.last().html, /boom/);
  assert.match(t.last().html, /data-action="retry"/);
  await t.c.retry();
  assert.match(t.last().html, /dashboard__tiles/);
});

test("not authorized and unknown site messages", async () => {
  let msg = "stats: not authorized";
  const t = setup({ stats: async () => { throw new Error(msg); } });
  await t.c.start();
  assert.match(t.last().html, /This site is not public\. Sign in as an owner to see it\./);
  msg = "unknown site";
  await t.c.retry();
  assert.match(t.last().html, /There is no site with this ID\./);
});

test("not an owner shows the principal and keeps sign-out available", async () => {
  const t = setup({ signedIn: true, listSites: async () => { throw new Error("list_sites: not an owner"); } });
  await t.c.start();
  assert.match(t.last().html, /not an owner of the canister/);
  assert.match(t.last().html, /prin-1/);
  assert.equal(t.last().signedIn, true);
  assert.equal(t.last().busy, false);
});

test("a slow first response does not overwrite a later one", async () => {
  const pending = [];
  const t = setup({
    search: `${base}&site=a`,
    stats: (site) => new Promise((res) => pending.push(() => res({ site, total: { views: 1, sessions: 1, visitors: 1 }, days: [], paths: [{ key: `/${site}`, views: 1, sessions: 1, visitors: 1 }] }))),
  });
  const first = t.c.start();
  while (!pending.length) await new Promise((r) => setTimeout(r, 0));
  const second = t.c.selectSite("b");
  pending[1]();
  await second;
  pending[0]();
  await first;
  assert.match(t.last().html, /\/b/);
  assert.doesNotMatch(t.last().html, /\/a</);
});

test("no canister parameter makes no calls", async () => {
  const t = setup({ search: "?site=a" });
  await t.c.start();
  assert.deepEqual(t.calls, []);
  assert.match(t.last().html, /Add \?canister=&lt;canister-id&gt; to the address/);
});

test("sign-in restarts with the identity; sign-out restarts anonymously", async () => {
  const t = setup();
  await t.c.start();
  await t.c.signIn();
  assert.equal(t.last().signedIn, true);
  assert.ok(names(t.calls).includes("listSites"));
  await t.c.signOut();
  assert.equal(t.last().signedIn, false);
});

test("a failed sign-in leaves the page as it was with a message", async () => {
  const t = setup();
  await t.c.start();
  t.auth.login = async () => { throw new Error("closed"); };
  const html = t.last().html;
  await t.c.signIn();
  assert.equal(t.last().html, html);
  assert.ok(t.last().message);
});
