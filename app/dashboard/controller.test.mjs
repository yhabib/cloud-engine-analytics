import test from "node:test";
import assert from "node:assert/strict";
import { createController } from "./controller.js";
import { ownerCommand } from "./onboarding.js";
import { escape } from "./chart.js";

const CANISTER = "aaaaa-aa";
const TODAY = 20000;
const base = `?canister=${CANISTER}`;

function setup({ signedIn = false, search = base, path = "/sites/a", canisterId = CANISTER, sites = ["a", "b"], publicSites = ["p"], stats, listSites, addSite } = {}) {
  const calls = [];
  const renders = [];
  const urls = [];
  const gone = [];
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
    addSite: addSite ?? (async (id, origins) => { calls.push(["addSite", id, origins]); }),
    listPublicSites: async () => { calls.push(["listPublicSites"]); return publicSites; },
  };
  const opts = { identity: undefined };
  const c = createController({
    createClient: (o) => { calls.push(["createClient", o.identity ?? null]); return client; },
    createAuth: async () => auth,
    search,
    pathname: path,
    canisterId,
    setUrl: (u) => urls.push(u),
    navigate: (u) => gone.push(u),
    todayDay: () => TODAY,
    render: (s) => renders.push(s),
  });
  return { c, calls, renders, urls, gone, auth, opts, last: () => renders.at(-1) };
}
const names = (calls) => calls.map((x) => x[0]);

test("anonymous start uses listPublicSites and never listSites", async () => {
  const t = setup({ path: "/sites/p" });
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

test("home redirects to /sites and shows the list", async () => {
  const t = setup({ path: "/", search: "" });
  await t.c.start();
  assert.deepEqual(t.urls, ["/sites"]);
  assert.match(t.last().html, /data-site-list/);
  const withCanister = setup({ path: "/index.html", search: "" });
  await withCanister.c.start();
  assert.deepEqual(withCanister.urls, ["/sites"]);
  const dev = setup({ path: "/", search: `?canister=${CANISTER}` });
  await dev.c.start();
  assert.deepEqual(dev.urls, [`/sites?canister=${CANISTER}`]);
});

test("/sites renders a link per site; range and metric only when in the address", async () => {
  const t = setup({ signedIn: true, path: "/sites", search: `${base}&range=7d` });
  await t.c.start();
  assert.equal(t.last().site, null);
  assert.ok(!names(t.calls).includes("stats"));
  const html = t.last().html;
  assert.ok(html.includes(`href="/sites/a?canister=${CANISTER}&amp;range=7d"`));
  assert.ok(html.includes(`href="/sites/b?canister=${CANISTER}&amp;range=7d"`));
  const anon = setup({ path: "/sites/", search: "" });
  await anon.c.start();
  assert.ok(anon.last().html.includes('href="/sites/p"'));
  assert.ok(!anon.last().html.includes('href="/sites/a"'));
  assert.deepEqual(anon.urls, []);
});

test("an unknown path shows a notice linking to /sites", async () => {
  const t = setup({ path: "/nope" });
  await t.c.start();
  assert.match(t.last().html, /This page does not exist\./);
  assert.ok(t.last().html.includes(`href="/sites?canister=${CANISTER}"`));
  assert.deepEqual(t.calls, []);
});

test("site comes from the path, range from the query, and both are written back after a change", async () => {
  const t = setup({ signedIn: true, path: "/sites/b", search: `${base}&range=7d` });
  await t.c.start();
  assert.equal(t.last().site, "b");
  assert.equal(t.last().range, "7d");
  await t.c.selectRange("12m");
  assert.equal(t.urls.at(-1), `/sites/b?canister=${CANISTER}&range=12m&metric=visitors`);
  await t.c.selectSite("a");
  assert.equal(t.gone.at(-1), `/sites/a?canister=${CANISTER}&range=12m&metric=visitors`);
});

test("a URL site that is not listed is still tried", async () => {
  const t = setup({ path: "/sites/hidden" });
  await t.c.start();
  assert.deepEqual(t.calls.find((x) => x[0] === "stats").slice(0, 2), ["stats", "hidden"]);
  assert.ok(t.last().sites.includes("hidden"));
});

test("from/to for each range", async () => {
  for (const [range, span] of [["7d", 6], ["30d", 29], ["12m", 364]]) {
    const t = setup({ search: `${base}&range=${range}` });
    await t.c.start();
    assert.deepEqual(t.calls.find((x) => x[0] === "stats"), ["stats", "a", TODAY - span, TODAY]);
  }
});

test("loading is rendered before the report", async () => {
  const t = setup();
  await t.c.start();
  const html = t.renders.map((r) => r.html);
  const li = html.findIndex((h) => h.includes("aria-busy"));
  const ri = html.findIndex((h) => h.includes("ledger-cols"));
  assert.ok(li >= 0 && ri > li);
});

test("no site: empty with a sign-in hint when anonymous", async () => {
  const t = setup({ publicSites: [], path: "/sites" });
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
  assert.match(t.last().html, /ledger-cols/);
});

function assertNotice(html, kind) {
  assert.equal((html.match(/button--primary/g) || []).length, 1);
  assert.match(html, /data-notice/);
  assert.doesNotMatch(html, /role="alert"|dashboard__state--error|Retry/);
  if (kind === "link") assert.match(html, /<a class="button button--primary"/);
  else assert.match(html, /<button type="button" class="button button--primary" data-action="sign-in">Sign in<\/button>/);
}

test("anonymous not authorized is a sign-in notice", async () => {
  const t = setup({ stats: async () => { throw new Error("stats: not authorized"); } });
  await t.c.start();
  assert.match(t.last().html, /This site is not public\. Sign in as an owner to see it\./);
  assertNotice(t.last().html, "button");
});

test("signed in not authorized stays an error with retry", async () => {
  const t = setup({ signedIn: true, stats: async () => { throw new Error("stats: not authorized"); } });
  await t.c.start();
  assert.match(t.last().html, /dashboard__state--error/);
  assert.match(t.last().html, /data-action="retry"/);
});

test("unknown site is a notice linking to all sites", async () => {
  const t = setup({ stats: async () => { throw new Error("unknown site"); } });
  await t.c.start();
  assert.match(t.last().html, /There is no site with this ID\./);
  assertNotice(t.last().html, "link");
  const href = t.last().html.match(/href="([^"]*)"/)[1];
  assert.match(href, /^\/sites\?/);
  assert.ok(href.includes(CANISTER));
  assert.doesNotMatch(href, /site=/);
});

test("missing canister is a notice linking to the docs", async () => {
  const t = setup({ search: "", canisterId: null });
  await t.c.start();
  assertNotice(t.last().html, "link");
  assert.match(t.last().html, /href="\/docs\/index\.html"/);
  assert.match(t.last().html, /does not know its analytics canister/);
});

test("not an owner shows the principal and the add_owner command", async () => {
  const t = setup({ signedIn: true, listSites: async () => { throw new Error("list_sites: not an owner"); } });
  await t.c.start();
  const html = t.last().html;
  assert.match(html, /prin-1/);
  assert.ok(html.includes(escape(ownerCommand(CANISTER, "prin-1"))));
  assert.ok(html.includes(CANISTER));
  assert.match(html, /data-action="retry"/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.equal(t.last().signedIn, true);
  assert.equal(t.last().busy, false);
});

test("signed in with no sites shows the create form and loads no stats", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/sites" });
  await t.c.start();
  assert.match(t.last().html, /data-form="create-site"/);
  assert.ok(!names(t.calls).includes("stats"));
  const anon = setup({ publicSites: [], path: "/sites" });
  await anon.c.start();
  assert.match(anon.last().html, /Sign in to see your sites/);
  assertNotice(anon.last().html, "button");
  assert.doesNotMatch(anon.last().html, /create-site/);
});

test("createSite rejects bad input without calling addSite", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/sites" });
  await t.c.start();
  const bad = await t.c.createSite("Bad ID!", "https://example.com");
  assert.ok(bad.error);
  assert.match(t.last().html, /role="alert"[^>]*>[^<]*\S/);
  assert.match(t.last().html, /Bad ID!/);
  const none = await t.c.createSite("shop", "");
  assert.ok(none.error);
  assert.match(t.last().html, /value="shop"/);
  assert.ok(!names(t.calls).includes("addSite"));
});

test("createSite success adds the site and goes to its page", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/sites" });
  await t.c.start();
  const r = await t.c.createSite(" shop ", "https://example.com\nhttps://www.example.com");
  assert.deepEqual(r, { id: "shop" });
  assert.deepEqual(t.calls.find((x) => x[0] === "addSite"), ["addSite", "shop", ["https://example.com", "https://www.example.com"]]);
  assert.deepEqual(t.gone, [`/sites/shop?canister=${CANISTER}`]);
});

test("a failing addSite shows its message and resolves to an error", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/sites", addSite: async () => { throw new Error("boom happened"); } });
  await t.c.start();
  const r = await t.c.createSite("shop", "https://example.com");
  assert.deepEqual(r, { error: "boom happened" });
  assert.match(t.last().html, /boom happened/);
  assert.match(t.last().html, /value="shop"/);
});

test("createSite outside the create-site state does nothing", async () => {
  const t = setup({ signedIn: true });
  await t.c.start();
  const before = t.calls.length;
  const r = await t.c.createSite("shop", "https://example.com");
  assert.deepEqual(r, { error: "No site form is open." });
  assert.equal(t.calls.length, before);
});

test("a slow first response does not overwrite a later one", async () => {
  const pending = [];
  const t = setup({
    stats: (site) => new Promise((res) => pending.push(() => res({ site, total: { views: 1, sessions: 1, visitors: 1 }, days: [], paths: [{ key: `/${site}`, views: 1, sessions: 1, visitors: 1 }] }))),
  });
  const first = t.c.start();
  while (pending.length < 1) await new Promise((r) => setTimeout(r, 0));
  const second = t.c.selectRange("7d");
  pending[1]();
  await second;
  pending[0]();
  await first;
  assert.equal(t.last().range, "7d");
  assert.equal(t.renders.filter((r) => r.stats).length, 1);
});

test("no canister parameter makes no calls", async () => {
  const t = setup({ search: "?site=a", canisterId: null });
  await t.c.start();
  assert.deepEqual(t.calls, []);
  assert.match(t.last().html, /does not know its analytics canister[\s\S]*ANALYTICS_CANISTER_ID[\s\S]*icp deploy[\s\S]*\?canister=&lt;canister-id&gt;/);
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

// ---- waiting for the first visit ----
const EMPTY = { total: { views: 0, sessions: 0, visitors: 0 }, days: [], events: [] };
const FULL = { total: { views: 3, sessions: 1, visitors: 1 }, days: [], events: [] };

function withTimers(opts) {
  const timers = [];
  const cleared = [];
  const statCalls = [];
  let fn = opts.results;
  const calls = [];
  const renders = [];
  const auth = {
    isAuthenticated: () => opts.signedIn ?? true,
    identity: () => ({ id: 1 }),
    principal: () => "prin-1",
    login: async () => {},
    logout: async () => {},
  };
  const client = {
    stats: async (site, from, to) => {
      statCalls.push([site, from, to]);
      const r = await fn(statCalls.length);
      if (r instanceof Error) throw r;
      return r;
    },
    listSites: async () => [{ id: "a" }, { id: "b" }],
    listPublicSites: async () => ["a"],
  };
  const c = createController({
    createClient: () => client,
    createAuth: async () => auth,
    search: `?canister=${CANISTER}`,
    pathname: "/sites/a",
    canisterId: CANISTER,
    setUrl: () => {},
    navigate: () => {},
    todayDay: () => TODAY,
    render: (s) => renders.push(s),
    trackerUrl: "https://x.test/tracker.js",
    setTimer: (cb, ms) => { timers.push({ cb, ms }); return timers.length; },
    clearTimer: (h) => cleared.push(h),
  });
  return { c, timers, cleared, statCalls, renders, last: () => renders.at(-1), setResults: (f) => { fn = f; } };
}

test("empty site while signed in shows the install snippet and polls", async () => {
  const t = withTimers({ results: () => EMPTY });
  await t.c.start();
  const html = t.last().html;
  assert.match(html, /data-waiting/);
  assert.ok(html.includes(escape('data-site-id="a"')));
  assert.ok(html.includes("https://aaaaa-aa.icp.net"));
  assert.ok(html.includes("https://x.test/tracker.js"));
  assert.equal(t.last().busy, false);
  assert.equal(t.timers.length, 1);
  assert.equal(t.timers[0].ms, 5000);
  // calls: the range, then the retention window
  assert.deepEqual(t.statCalls[1], ["a", TODAY - 395, TODAY]);
});

test("a check without data keeps waiting; with data it renders the report", async () => {
  const t = withTimers({ results: () => EMPTY });
  await t.c.start();
  await t.timers[0].cb();
  assert.equal(t.timers.length, 2);
  assert.match(t.last().html, /data-waiting/);
  t.setResults(() => FULL);
  await t.timers[1].cb();
  assert.match(t.last().html, /ledger-cols/);
  assert.equal(t.timers.length, 2);
});

test("empty range but data in the retention window renders the report", async () => {
  const t = withTimers({ results: (n) => (n === 1 ? EMPTY : FULL) });
  await t.c.start();
  assert.match(t.last().html, /ledger-cols/);
  assert.equal(t.timers.length, 0);
});

test("anonymous visitor of an empty public site gets the report and no polling", async () => {
  const t = withTimers({ signedIn: false, results: () => EMPTY });
  await t.c.start();
  assert.match(t.last().html, /ledger-cols/);
  assert.equal(t.statCalls.length, 1); // the range only
  assert.equal(t.timers.length, 0);
});

for (const [name, act] of [
  ["selectSite", (c) => c.selectSite("b")],
  ["selectRange", (c) => c.selectRange("7d")],
  ["signOut", (c) => c.signOut()],
]) {
  test(`${name} while waiting clears the timer`, async () => {
    const t = withTimers({ results: () => EMPTY });
    await t.c.start();
    await act(t.c);
    assert.ok(t.cleared.includes(1));
  });

  test(`a check that resolves after ${name} renders nothing`, async () => {
    const t = withTimers({ results: () => EMPTY });
    await t.c.start();
    // the check hangs until we release it
    let release;
    t.setResults(() => new Promise((r) => (release = () => r(FULL))));
    const late = t.timers[0].cb();
    await Promise.resolve();
    t.setResults(() => EMPTY);
    await act(t.c);
    const renders = t.renders.length;
    const timers = t.timers.length;
    release();
    await late;
    assert.equal(t.renders.length, renders);
    assert.equal(t.timers.length, timers);
  });
}

test("a failing check keeps the waiting panel and sets the next timer", async () => {
  const t = withTimers({ results: () => EMPTY });
  await t.c.start();
  t.setResults(() => new Error("boom"));
  await t.timers[0].cb();
  assert.match(t.last().html, /data-waiting/);
  assert.equal(t.timers.length, 2);
});

test("metric comes from the address and defaults to visitors", async () => {
  const a = setup({ search: `${base}&metric=views` });
  await a.c.start();
  assert.equal(a.last().metric, "views");
  const b = setup({ search: `${base}&metric=nope` });
  await b.c.start();
  assert.equal(b.last().metric, "visitors");
});

test("selectMetric writes the address, renders once and does not reload", async () => {
  const t = setup({ search: `${base}&range=7d` });
  await t.c.start();
  const statsCalls = t.calls.filter((x) => x[0] === "stats").length;
  const renders = t.renders.length;
  t.c.selectMetric("sessions");
  assert.equal(t.renders.length, renders + 1);
  assert.equal(t.last().metric, "sessions");
  assert.ok(t.last().stats);
  assert.equal(t.calls.filter((x) => x[0] === "stats").length, statsCalls);
  assert.equal(t.urls.at(-1), `/sites/a?canister=${CANISTER}&range=7d&metric=sessions`);
});

test("the bounce rate is a metric of the address and of selectMetric", async () => {
  const t = setup({ search: `${base}&metric=bounce-rate` });
  await t.c.start();
  assert.equal(t.last().metric, "bounce-rate");
  t.c.selectMetric("visitors");
  t.c.selectMetric("bounce-rate");
  assert.equal(t.last().metric, "bounce-rate");
  assert.equal(new URLSearchParams(t.urls.at(-1)).get("metric"), "bounce-rate");
});

test("selectMetric ignores an unknown id", async () => {
  const t = setup();
  await t.c.start();
  const renders = t.renders.length;
  t.c.selectMetric("bogus");
  assert.equal(t.renders.length, renders);
  assert.equal(t.urls.length, 0);
  assert.equal(t.last().metric, "visitors");
});

test("a range change keeps the metric in the address", async () => {
  const t = setup({ search: `${base}&metric=views-per-session` });
  await t.c.start();
  await t.c.selectRange("12m");
  const q = new URLSearchParams(t.urls.at(-1));
  assert.equal(q.get("metric"), "views-per-session");
  assert.equal(q.get("range"), "12m");
  await t.c.selectSite("b");
  assert.equal(new URLSearchParams(t.gone.at(-1).split("?")[1]).get("metric"), "views-per-session");
});

test("stats is set with the report and null for every other page", async () => {
  const t = setup();
  await t.c.start();
  assert.equal(t.last().stats.site, "a");
  assert.equal(t.renders.find((r) => r.html.includes("aria-busy")).stats, null);

  const err = setup({ stats: async () => { throw new Error("boom"); } });
  await err.c.start();
  assert.equal(err.last().stats, null);

  const notice = setup({ search: "", canisterId: null });
  await notice.c.start();
  assert.equal(notice.last().stats, null);

  const owner = setup({ signedIn: true, listSites: async () => { throw new Error("not an owner"); } });
  await owner.c.start();
  assert.equal(owner.last().stats, null);

  const create = setup({ signedIn: true, sites: [], path: "/sites" });
  await create.c.start();
  assert.equal(create.last().stats, null);

  const wait = withTimers({ results: () => EMPTY });
  await wait.c.start();
  assert.match(wait.last().html, /data-waiting/);
  assert.equal(wait.last().stats, null);
});

const withDays = (site, from, to) => ({ site, from, to, total: { views: 1, sessions: 1, visitors: 1 }, days: [] });

test("a load makes one stats call for the range and the state has no prior key", async () => {
  const t = setup({ search: `${base}&range=7d`, stats: async (site, from, to) => { t.calls.push(["stats", site, from, to]); return withDays(site, from, to); } });
  await t.c.start();
  const calls = t.calls.filter((x) => x[0] === "stats");
  assert.deepEqual(calls, [["stats", "a", TODAY - 6, TODAY]]);
  assert.ok(t.last().stats);
  assert.ok(!("prior" in t.last()));
});

test("a controller given canisterId works with an empty query and writes no canister", async () => {
  const t = setup({ signedIn: true, search: "" });
  await t.c.start();
  assert.deepEqual(t.calls[0], ["createClient", { id: 1 }]);
  assert.equal(t.last().site, "a");
  await t.c.selectSite("b");
  await t.c.selectRange("7d");
  t.c.selectMetric("views");
  assert.equal(t.urls.length, 2);
  assert.equal(t.urls.at(-1), "/sites/a?range=7d&metric=views");
  assert.equal(t.gone.at(-1), "/sites/b?range=30d&metric=visitors");
});
