import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createController, LIVE_MS, REALTIME_MS } from "./controller.js";
import { ownerCommand, POLL_MS } from "./onboarding.js";
import { escape } from "../lib/escape.js";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.js";
import { MAX_CUSTOM_DAYS } from "@cloud-engine-analytics/shared/range.js";
import { sharedDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { trapText } from "./fixtures/errors.mjs";

const CANISTER = "aaaaa-aa";
const TODAY = 20000;
const NOW = 480000 * 3600000 + 1234;
const TO_HOUR = 480000;
const base = `?canister=${CANISTER}`;

function setup({
  signedIn = false,
  search = base,
  path = "/site/",
  site = "a",
  canisterId = CANISTER,
  sites = ["a", "b"],
  publicSites = ["p"],
  stats,
  listSites,
  addSite,
  live,
  realtime,
  hourly,
  isVisible,
  overview,
  resources,
  now = () => NOW,
  today = TODAY,
  notes,
} = {}) {
  const timers = [];
  const cleared = [];
  let visible = true;
  const calls = [];
  const renders = [];
  const urls = [];
  const gone = [];
  const auth = {
    signedIn,
    isAuthenticated: () => auth.signedIn,
    identity: () => (auth.signedIn ? { id: 1 } : null),
    principal: () => (auth.signedIn ? "prin-1" : null),
    login: async () => {
      auth.signedIn = true;
    },
    logout: async () => {
      auth.signedIn = false;
    },
  };
  const client = {
    stats:
      stats ??
      (async (site, from, to) => {
        calls.push(["stats", site, from, to]);
        return { site, from, to, total: { views: 1, sessions: 1, visitors: 1 }, days: [] };
      }),
    listSites:
      listSites ??
      (async () => {
        calls.push(["listSites"]);
        return sites.map((id) => ({ id, origins: [], isPublic: false }));
      }),
    addSite:
      addSite ??
      (async (id, origins) => {
        calls.push(["addSite", id, origins]);
      }),
    listPublicSites: async () => {
      calls.push(["listPublicSites"]);
      return publicSites;
    },
    hourly:
      hourly ??
      (async (site, a, b) => {
        calls.push(["hourly", site, a, b]);
        return [{ hour: a, views: 2, sessions: 1, visitors: 1, bounces: 0 }];
      }),
    realtime:
      realtime ??
      (async (site) => {
        calls.push(["realtime", site]);
        return { live: 3, minutes: [{ minute: 1, views: 1, visitors: 1 }] };
      }),
    overview:
      overview ??
      (async (from, to) => {
        calls.push(["overview", from, to]);
        const ids = auth.signedIn ? sites : publicSites;
        return ids.map((site, i) => ({
          site,
          hours: [{ hour: to, views: 2, sessions: 1, visitors: i + 1, bounces: 0 }],
        }));
      }),
    ...(resources === null
      ? {}
      : {
          resources:
            resources ??
            (async () => {
              calls.push(["resources"]);
              return { cycles: 1234567890123, stableMemoryBytes: 1536, memoryBytes: 52428800 };
            }),
        }),
    live:
      live ??
      (async (site) => {
        calls.push(["live", site]);
        return 4;
      }),
  };
  const opts = { identity: undefined };
  // The site page keeps its id in the query; `site` fills it in unless the search has one.
  const effectiveSearch =
    typeof search === "string" && path === "/site/" && site != null && !new URLSearchParams(search).has("id")
      ? `?id=${site}${search.length > 1 ? `&${search.replace(/^\?/, "")}` : ""}`
      : search;
  const c = createController({
    createClient: (o) => {
      calls.push(["createClient", o.identity ?? null]);
      return client;
    },
    createAuth: async () => auth,
    search: effectiveSearch,
    pathname: path,
    canisterId,
    setUrl: (u) => urls.push(u),
    navigate: (u) => gone.push(u),
    todayDay: () => today,
    now,
    render: (s) => renders.push(s),
    setTimer: (cb, ms) => {
      timers.push({ cb, ms, on: true });
      return timers.length;
    },
    clearTimer: (h) => {
      cleared.push(h);
      timers[h - 1].on = false;
    },
    isVisible: () => visible,
    ...(notes ? { notes } : {}),
  });
  // Fire the pending timer(s) with the given delay and wait for them.
  const fire = async (ms) => {
    for (const t of timers.filter((x) => x.on && x.ms === ms)) {
      t.on = false;
      await t.cb();
    }
  };
  const setVisible = (v) => {
    visible = v;
  };
  return { c, calls, renders, urls, gone, auth, opts, timers, cleared, fire, setVisible, last: () => renders.at(-1) };
}
const names = (calls) => calls.map((x) => x[0]);

const customFixtures = JSON.parse(readFileSync(join(sharedDir, "fixtures/custom-range.json"), "utf8"));
const fixtureToday = 20521;
const searchOf = (path) => new URL(path, "https://example.test").search;

test("a nine-day custom range from the address loads its UTC days", async () => {
  const { path, params } = customFixtures[0];
  const t = setup({ search: searchOf(path), today: fixtureToday });
  await t.c.start();
  assert.equal(t.renders[0].from, null);
  assert.equal(t.renders[0].to, null);
  assert.deepEqual(
    t.calls.find(([name]) => name === "stats"),
    ["stats", "a", params.from, params.to],
  );
  assert.ok(!names(t.calls).includes("hourly"));
  const { range, from, to, zone, hours } = t.last();
  assert.deepEqual(
    { range, from, to, zone, hours },
    {
      range: "custom",
      from: params.from,
      to: params.to,
      zone: "local",
      hours: null,
    },
  );
});

test("a custom day at the hourly retention boundary loads its 24 UTC hours", async () => {
  const { path, params } = customFixtures[1];
  const t = setup({ search: searchOf(path), today: fixtureToday });
  await t.c.start();
  const fromHour = params.from * 24;
  assert.deepEqual(
    t.calls.find(([name]) => name === "stats"),
    ["stats", "a", params.from, params.to],
  );
  assert.deepEqual(
    t.calls.filter(([name]) => name === "hourly"),
    [["hourly", "a", fromHour, fromHour + 23]],
  );
  assert.deepEqual(t.last().hours, [{ hour: fromHour, views: 2, sessions: 1, visitors: 1, bounces: 0 }]);
  assert.equal(t.last().zone, "utc");
});

test("custom selection validates days and stops realtime refresh while keeping the live timer", async () => {
  const t = setup({ search: "?range=realtime&tz=utc" });
  await t.c.start();
  const before = t.calls.length;
  const renders = t.renders.length;
  for (const [from, to] of [
    [TODAY, TODAY - 1],
    [TODAY, TODAY + 1],
    [TODAY - MAX_CUSTOM_DAYS, TODAY],
    [TODAY - 0.5, TODAY],
    [TODAY, String(TODAY)],
  ]) {
    await t.c.selectCustomRange(from, to);
  }
  assert.equal(t.calls.length, before);
  assert.equal(t.renders.length, renders);
  assert.deepEqual(t.urls, []);

  const oldest = TODAY - (MAX_CUSTOM_DAYS - 1);
  await t.c.selectCustomRange(oldest, TODAY);
  assert.deepEqual(t.calls[before], ["stats", "a", oldest, TODAY]);
  assert.equal(t.last().range, "custom");
  assert.equal(t.last().zone, "utc");
  assert.equal(t.timers.filter((timer) => timer.on).length, 1);
  const after = t.calls.length;
  await t.c.selectCustomRange(oldest, TODAY);
  assert.equal(t.calls.length, after);
  assert.equal(t.urls.length, 1);
  await t.fire(LIVE_MS);
  assert.deepEqual(t.calls.slice(after), [["live", "a"]]);

  await t.c.selectRange("today");
  assert.equal(t.urls.at(-1), "/site/?id=a&range=today&metric=visitors&tz=utc");
  assert.equal(t.last().from, TODAY);
  assert.equal(t.last().to, TODAY);
});

test("selectZone renders without client calls and ignores invalid or unchanged zones", async () => {
  const t = setup({ search: "?range=today&metric=visitors" });
  await t.c.start();
  const before = t.calls.length;
  const renders = t.renders.length;
  t.c.selectZone("utc");
  t.c.selectZone("utc");
  t.c.selectZone("UTC");
  assert.equal(t.last().zone, "utc");
  assert.equal(t.calls.length, before);
  assert.equal(t.renders.length, renders + 1);
  assert.equal(t.urls.length, 1);
  t.c.selectZone("local");
  assert.equal(t.last().zone, "local");
  assert.equal(t.urls.at(-1), "/site/?id=a&range=today&metric=visitors");
  assert.equal(t.calls.length, before);
});

test("controller writes every writable custom-range fixture path", async () => {
  const written = [];
  for (const { path, site, params, parseOnly } of customFixtures) {
    if (parseOnly) continue;
    const search = new URLSearchParams(searchOf(path));
    if (params.range === "custom") {
      for (const key of ["range", "from", "to"]) search.delete(key);
    } else {
      search.delete("tz");
    }
    const t = setup({ site, search: search.toString(), today: fixtureToday });
    await t.c.start();
    if (params.range === "custom") await t.c.selectCustomRange(params.from, params.to);
    else t.c.selectZone(params.tz);
    written.push(...t.urls);
  }
  assert.deepEqual(
    written,
    customFixtures.filter(({ parseOnly }) => !parseOnly).map(({ path }) => path),
  );
});

test("site switches and grid links carry custom dates and zone", async () => {
  const search = searchOf(customFixtures[1].path);
  const t = setup({ search, today: fixtureToday });
  await t.c.start();
  await t.c.selectSite("b");
  assert.deepEqual(t.gone, [`/site/?id=b&${search.slice(1).replace(/^id=a&?/, "")}`]);

  const grid = setup({ path: "/", search, publicSites: ["a"] });
  await grid.c.start();
  assert.ok(String(grid.last().html).includes(`href="${escape(customFixtures[1].path)}"`));
  assert.equal(grid.last().from, null);
  assert.equal(grid.last().to, null);

  const invalid = setup({
    path: "/",
    search: "?range=custom&from=2026-02-30&to=2026-03-03&tz=UTC",
    publicSites: ["a"],
  });
  await invalid.c.start();
  assert.ok(String(invalid.last().html).includes('href="/site/?id=a"'));
});

test("anonymous start uses listPublicSites and never listSites", async () => {
  const t = setup({ site: "p" });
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

test("/ shows the grid and makes no setUrl call", async () => {
  for (const path of ["/", "/index.html"]) {
    const t = setup({ path, search: "" });
    await t.c.start();
    assert.deepEqual(t.urls, []);
    assert.match(String(t.last().html), /data-site-grid/);
  }
  const dev = setup({ path: "/", search: `?canister=${CANISTER}` });
  await dev.c.start();
  assert.deepEqual(dev.urls, []);
});

test("/sites/a?range=7d rewrites the address to /site/?id=a&range=7d and shows site a", async () => {
  const t = setup({ path: "/sites/a", search: "?range=7d" });
  await t.c.start();
  assert.deepEqual(t.urls, ["/site/?id=a&range=7d"]);
  assert.equal(t.last().site, "a");
  assert.equal(t.last().range, "7d");
});

test("/sites/?canister=... goes to the grid at /?canister=...", async () => {
  const t = setup({ path: "/sites/", search: base });
  await t.c.start();
  assert.deepEqual(t.urls, [`/?canister=${CANISTER}`]);
  assert.match(String(t.last().html), /data-site-grid/);
});

test("/site/ without id shows the notice linking to /", async () => {
  const t = setup({ path: "/site/", site: null, search: "" });
  await t.c.start();
  assert.match(String(t.last().html), /This page does not exist\./);
  assert.equal(String(t.last().html).match(/href="([^"]*)"/)[1], "/");
  assert.deepEqual(t.calls, []);
});

test("/sites: header, loading cards, one overview call, then a card per site", async () => {
  const t = setup({ signedIn: true, path: "/", search: `${base}&range=7d` });
  await t.c.start();
  const loading = t.renders.find(
    (r) => String(r.html).includes("data-sites") && !String(r.html).includes("data-site-card"),
  );
  assert.ok(String(loading.html).includes("data-add-site"));
  assert.deepEqual(
    t.calls.filter((x) => x[0] === "overview"),
    [["overview", TO_HOUR - 47, TO_HOUR]],
  );
  for (const n of ["stats", "hourly", "live"]) assert.ok(!names(t.calls).includes(n), n);
  assert.equal(t.last().site, null);
  const html = String(t.last().html);
  assert.ok(html.includes(`href="/site/?id=a&amp;canister=${CANISTER}&amp;range=7d"`));
  assert.ok(html.includes(`href="/site/?id=b&amp;canister=${CANISTER}&amp;range=7d"`));
  assert.ok(html.includes("data-all-sites"));
  const plain = setup({ signedIn: true, path: "/", search: "", canisterId: CANISTER });
  await plain.c.start();
  assert.ok(String(plain.last().html).includes('href="/site/?id=a"'));
});

test("anonymous visitor: public sites, Sign in, no Add site, no All sites for one", async () => {
  const t = setup({ path: "/", search: "" });
  await t.c.start();
  const html = String(t.last().html);
  assert.ok(html.includes('href="/site/?id=p"'));
  assert.ok(!html.includes('href="/site/?id=a"'));
  assert.ok(html.includes('data-action="sign-in"'));
  assert.ok(!html.includes("data-add-site"));
  assert.ok(!html.includes("data-all-sites"));
  assert.ok(!names(t.calls).includes("listSites"));
  assert.deepEqual(t.urls, []);
});

test("setQuery and setSort change only the grid", async () => {
  const t = setup({ signedIn: true, path: "/", sites: ["alpha", "beta", "gamma"] });
  await t.c.start();
  const html = String(t.last().html);
  t.c.setQuery("BET");
  let s = t.last();
  assert.equal(String(s.html), html);
  assert.ok(String(s.grid).includes('href="/site/?id=beta') && !String(s.grid).includes('href="/site/?id=alpha'));
  assert.ok(String(s.grid).includes("data-all-sites"));
  t.c.setQuery("");
  s = t.last();
  assert.ok(String(s.grid).indexOf("/site/?id=gamma") < String(s.grid).indexOf("/site/?id=alpha"));
  t.c.setSort("name");
  s = t.last();
  assert.ok(String(s.grid).indexOf("/site/?id=alpha") < String(s.grid).indexOf("/site/?id=gamma"));
  const n = t.renders.length;
  t.c.setSort("bogus");
  assert.equal(t.renders.length, n);
  assert.equal(String(s.html), html);
});

test("an overview error shows Retry and Retry starts again", async () => {
  let fail = true;
  const t = setup({
    signedIn: true,
    path: "/",
    overview: async () => {
      if (fail) throw new Error(trapText("invalidRange"));
      return [];
    },
  });
  await t.c.start();
  assert.match(String(t.last().html), /invalid range/);
  assert.ok(String(t.last().html).includes('data-action="retry"'));
  fail = false;
  await t.c.retry();
  assert.ok(String(t.last().html).includes("data-site-grid"));
});

test("/sites hides search for one site and shows it for two", async () => {
  const one = setup({ signedIn: true, path: "/", sites: ["a"] });
  await one.c.start();
  assert.ok(one.renders.every((r) => !String(r.html).includes("data-site-search")));
  const two = setup({ signedIn: true, path: "/", sites: ["a", "b"] });
  await two.c.start();
  assert.ok(String(two.last().html).includes("data-site-search"));
});

test("an unknown path shows a notice linking to /", async () => {
  const t = setup({ path: "/nope" });
  await t.c.start();
  assert.match(String(t.last().html), /This page does not exist\./);
  assert.ok(String(t.last().html).includes(`href="/?canister=${CANISTER}"`));
  assert.deepEqual(t.calls, []);
});

test("site comes from the path, range from the query, and both are written back after a change", async () => {
  const t = setup({ signedIn: true, site: "b", search: `${base}&range=7d` });
  await t.c.start();
  assert.equal(t.last().site, "b");
  assert.equal(t.last().range, "7d");
  await t.c.selectRange("12m");
  assert.equal(t.urls.at(-1), `/site/?id=b&canister=${CANISTER}&range=12m&metric=visitors`);
  await t.c.selectSite("a");
  assert.equal(t.gone.at(-1), `/site/?id=a&canister=${CANISTER}&range=12m&metric=visitors`);
});

test("a URL site that is not listed is still tried", async () => {
  const t = setup({ site: "hidden" });
  await t.c.start();
  assert.deepEqual(t.calls.find((x) => x[0] === "stats").slice(0, 2), ["stats", "hidden"]);
  assert.ok(t.last().sites.includes("hidden"));
});

const DATA_CALLS = ["stats", "hourly", "realtime", "live"];

test("a signed-in owner on a missing site sees the no-site notice and no data calls", async () => {
  const t = setup({ signedIn: true, sites: ["a", "b"], site: "missing" });
  await t.c.start();
  const { html: rendered, busy } = t.last();
  const html = String(rendered);
  assert.match(html, /There is no site with this ID\./);
  assertNotice(html, "link");
  const href = html.match(/href="([^"]*)"/)[1];
  assert.match(href, /^\/\?/);
  assert.ok(href.includes(CANISTER));
  assert.doesNotMatch(href, /site=/);
  assert.equal(busy, false);
  assert.deepEqual(
    t.calls.filter((x) => DATA_CALLS.includes(x[0])),
    [],
  );
  assert.deepEqual(t.timers, []);
  const callsBeforeRetry = t.calls.length;
  await t.c.retry();
  assert.deepEqual(names(t.calls.slice(callsBeforeRetry)), ["createClient", "listSites"]);
  assert.deepEqual(t.timers, []);
});

test("the no-site notice link has no canister parameter when the address has none", async () => {
  const t = setup({ signedIn: true, sites: ["a", "b"], site: "missing", search: "", canisterId: CANISTER });
  await t.c.start();
  assert.match(String(t.last().html), /There is no site with this ID\./);
  assertNotice(String(t.last().html), "link");
  assert.equal(String(t.last().html).match(/href="([^"]*)"/)[1], "/");
});

test("signed out on an unlisted site still calls stats", async () => {
  const t = setup({ site: "hidden" });
  await t.c.start();
  assert.ok(t.calls.some((x) => x[0] === "stats" && x[1] === "hidden"));
});

test("a signed-in owner on a listed site loads stats", async () => {
  const t = setup({ signedIn: true, sites: ["a", "b"], site: "a" });
  await t.c.start();
  assert.ok(t.calls.some((x) => x[0] === "stats" && x[1] === "a"));
});

test("from/to for each range", async () => {
  for (const [range, span] of [
    ["7d", 6],
    ["30d", 29],
    ["12m", 364],
  ]) {
    const t = setup({ search: `${base}&range=${range}` });
    await t.c.start();
    assert.deepEqual(
      t.calls.find((x) => x[0] === "stats"),
      ["stats", "a", TODAY - span, TODAY],
    );
  }
});

test("loading is rendered before the report", async () => {
  const t = setup();
  await t.c.start();
  const html = t.renders.map((r) => String(r.html));
  const li = html.findIndex((h) => h.includes("aria-busy"));
  const ri = html.findIndex((h) => h.includes("ledger-cols"));
  assert.ok(li >= 0 && ri > li);
});

test("no site: empty with a sign-in hint when anonymous", async () => {
  const t = setup({ publicSites: [], path: "/" });
  await t.c.start();
  assert.match(String(t.last().html), /Sign in/);
  assert.ok(!names(t.calls).includes("stats"));
});

test("an error then Retry succeeds", async () => {
  let n = 0;
  const t = setup({
    stats: async (site, from, to) => {
      if (n++ === 0) throw new Error("boom");
      return { site, from, to, total: {}, days: [] };
    },
  });
  await t.c.start();
  assert.match(String(t.last().html), /boom/);
  assert.match(String(t.last().html), /data-action="retry"/);
  await t.c.retry();
  assert.match(String(t.last().html), /ledger-cols/);
});

function assertNotice(html, kind) {
  assert.equal((html.match(/button--primary/g) || []).length, 1);
  assert.match(html, /data-notice/);
  assert.doesNotMatch(html, /role="alert"|dashboard__state--error|Retry/);
  if (kind === "link") assert.match(html, /<a class="button button--primary"/);
  else
    assert.match(html, /<button type="button" class="button button--primary" data-action="sign-in">Sign in<\/button>/);
}

test("anonymous not authorized is a sign-in notice", async () => {
  const t = setup({
    stats: async () => {
      throw new Error("stats: " + trapText("notAuthorized"));
    },
  });
  await t.c.start();
  assert.match(String(t.last().html), /This site is not public\. Sign in as an owner to see it\./);
  assertNotice(String(t.last().html), "button");
});

test("signed in not authorized stays an error with retry", async () => {
  const t = setup({
    signedIn: true,
    stats: async () => {
      throw new Error("stats: " + trapText("notAuthorized"));
    },
  });
  await t.c.start();
  assert.match(String(t.last().html), /dashboard__state--error/);
  assert.match(String(t.last().html), /data-action="retry"/);
});

test("unknown site is a notice linking to all sites", async () => {
  const t = setup({
    stats: async () => {
      throw new Error(trapText("unknownSite"));
    },
  });
  await t.c.start();
  assert.match(String(t.last().html), /There is no site with this ID\./);
  assertNotice(String(t.last().html), "link");
  const href = String(t.last().html).match(/href="([^"]*)"/)[1];
  assert.match(href, /^\/\?/);
  assert.ok(href.includes(CANISTER));
  assert.doesNotMatch(href, /site=/);
});

test("missing canister is a notice linking to the docs", async () => {
  const t = setup({ search: "", canisterId: null });
  await t.c.start();
  assertNotice(String(t.last().html), "link");
  assert.match(String(t.last().html), /href="\/docs\/index\.html"/);
  assert.match(String(t.last().html), /does not know its analytics canister/);
});

test("not an owner shows the principal and the add_owner command", async () => {
  const t = setup({
    signedIn: true,
    path: "/",
    listSites: async () => {
      throw new Error("list_sites: " + trapText("notAnOwner"));
    },
  });
  await t.c.start();
  const html = String(t.last().html);
  assert.match(html, /prin-1/);
  assert.ok(html.includes(escape(ownerCommand(CANISTER, "prin-1"))));
  assert.ok(html.includes(CANISTER));
  assert.match(html, /data-action="retry"/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.equal(t.last().signedIn, true);
  assert.equal(t.last().busy, false);
  assert.ok(!names(t.calls).includes("stats"));
});

test("signed-in viewer opens a site when listSites rejects not an owner", async () => {
  const t = setup({
    signedIn: true,
    site: "a",
    listSites: async () => {
      throw new Error("list_sites: " + trapText("notAnOwner"));
    },
  });
  await t.c.start();
  const last = t.last();
  assert.ok(last.stats);
  assert.equal(last.stats.site, "a");
  assert.match(String(last.html), /ledger-cols/);
  assert.doesNotMatch(String(last.html), /prin-1|add_owner|onboarding/);
  assert.deepEqual(
    t.calls.filter((x) => x[0] === "live"),
    [["live", "a"]],
  );
  assert.deepEqual(last.sites, ["a"]);
  assert.equal(last.site, "a");
  assert.equal(last.signedIn, true);
  assert.equal(last.busy, false);
});

test("signed-in non-owner on an unauthorized site shows the not-owner view", async () => {
  const t = setup({
    signedIn: true,
    site: "a",
    listSites: async () => {
      throw new Error("list_sites: " + trapText("notAnOwner"));
    },
    stats: async () => {
      throw new Error("stats: " + trapText("notAuthorized"));
    },
  });
  await t.c.start();
  const html = String(t.last().html);
  assert.match(html, /prin-1/);
  assert.ok(html.includes(escape(ownerCommand(CANISTER, "prin-1"))));
  assert.ok(html.includes(CANISTER));
  assert.match(html, /data-action="retry"/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.equal(t.last().stats, null);
  assert.equal(t.last().previous, null);
  assert.equal(t.last().signedIn, true);
  assert.equal(t.last().busy, false);
});

test("signed-in non-owner on a site keeps current handling for other stats errors", async () => {
  const unknown = setup({
    signedIn: true,
    site: "a",
    listSites: async () => {
      throw new Error("list_sites: " + trapText("notAnOwner"));
    },
    stats: async () => {
      throw new Error(trapText("unknownSite"));
    },
  });
  await unknown.c.start();
  assert.match(String(unknown.last().html), /There is no site with this ID\./);
  assertNotice(String(unknown.last().html), "link");

  const boom = setup({
    signedIn: true,
    site: "a",
    listSites: async () => {
      throw new Error("list_sites: " + trapText("notAnOwner"));
    },
    stats: async () => {
      throw new Error("boom");
    },
  });
  await boom.c.start();
  assert.match(String(boom.last().html), /dashboard__state--error/);
  assert.match(String(boom.last().html), /boom/);
});

test("signed-in non-owner with empty stats gets the report without snippet or polling", async () => {
  const t = setup({
    signedIn: true,
    site: "a",
    listSites: async () => {
      throw new Error("list_sites: " + trapText("notAnOwner"));
    },
    stats: async (site, from, to) => ({
      site,
      from,
      to,
      total: { views: 0, sessions: 0, visitors: 0 },
      days: [],
      events: [],
    }),
  });
  await t.c.start();
  const html = String(t.last().html);
  assert.ok(t.last().stats);
  assert.match(html, /ledger-cols/);
  assert.doesNotMatch(html, /data-waiting|data-snippet/);
  assert.equal(t.timers.filter((x) => x.ms === POLL_MS).length, 0);
});

test("signed in with no sites shows the create form and loads no stats", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/" });
  await t.c.start();
  assert.match(String(t.last().html), /data-form="create-site"/);
  assert.ok(!names(t.calls).includes("stats"));
  const anon = setup({ publicSites: [], path: "/" });
  await anon.c.start();
  assert.match(String(anon.last().html), /Sign in to see your sites/);
  assertNotice(String(anon.last().html), "button");
  assert.doesNotMatch(String(anon.last().html), /create-site/);
});

test("createSite rejects bad input without calling addSite", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/" });
  await t.c.start();
  const bad = await t.c.createSite("Bad ID!", "https://example.com");
  assert.ok(bad.error);
  assert.match(String(t.last().html), /role="alert"[^>]*>[^<]*\S/);
  assert.match(String(t.last().html), /Bad ID!/);
  const none = await t.c.createSite("shop", "");
  assert.ok(none.error);
  assert.match(String(t.last().html), /value="shop"/);
  assert.ok(!names(t.calls).includes("addSite"));
});

test("createSite success adds the site and goes to its page", async () => {
  const t = setup({ signedIn: true, sites: [], path: "/" });
  await t.c.start();
  const r = await t.c.createSite(" shop ", "https://example.com\nhttps://www.example.com");
  assert.deepEqual(r, { id: "shop" });
  assert.deepEqual(
    t.calls.find((x) => x[0] === "addSite"),
    ["addSite", "shop", ["https://example.com", "https://www.example.com"]],
  );
  assert.deepEqual(t.gone, [`/site/?id=shop&canister=${CANISTER}`]);
});

test("a failing addSite shows its message and resolves to an error", async () => {
  const t = setup({
    signedIn: true,
    sites: [],
    path: "/",
    addSite: async () => {
      throw new Error("boom happened");
    },
  });
  await t.c.start();
  const r = await t.c.createSite("shop", "https://example.com");
  assert.deepEqual(r, { error: "boom happened" });
  assert.match(String(t.last().html), /boom happened/);
  assert.match(String(t.last().html), /value="shop"/);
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
    stats: (site) =>
      new Promise((res) =>
        pending.push(() =>
          res({
            site,
            total: { views: 1, sessions: 1, visitors: 1 },
            days: [],
            paths: [{ key: `/${site}`, views: 1, sessions: 1, visitors: 1 }],
          }),
        ),
      ),
  });
  const first = t.c.start();
  while (pending.length < 2) await new Promise((r) => setTimeout(r, 0));
  const second = t.c.selectRange("7d");
  while (pending.length < 4) await new Promise((r) => setTimeout(r, 0));
  pending[2]();
  pending[3]();
  await second;
  pending[0]();
  pending[1]();
  await first;
  assert.equal(t.last().range, "7d");
  assert.equal(t.renders.filter((r) => r.stats).length, 1);
});

test("no canister parameter makes no calls", async () => {
  const t = setup({ search: "?site=a", canisterId: null });
  await t.c.start();
  assert.deepEqual(t.calls, []);
  assert.match(
    String(t.last().html),
    /does not know its analytics canister[\s\S]*ANALYTICS_CANISTER_ID[\s\S]*icp deploy[\s\S]*\?canister=&lt;canister-id&gt;/,
  );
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
  t.auth.login = async () => {
    throw new Error("closed");
  };
  const html = String(t.last().html);
  await t.c.signIn();
  assert.equal(String(t.last().html), html);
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
    search: `?id=a&canister=${CANISTER}`,
    pathname: "/site/",
    canisterId: CANISTER,
    setUrl: () => {},
    navigate: () => {},
    todayDay: () => TODAY,
    render: (s) => renders.push(s),
    trackerUrl: "https://x.test/tracker.js",
    location: opts.location,
    setTimer: (cb, ms) => {
      if (ms === LIVE_MS || ms === REALTIME_MS) return 1000 + ms;
      timers.push({ cb, ms });
      return timers.length;
    },
    clearTimer: (h) => cleared.push(h),
  });
  return {
    c,
    timers,
    cleared,
    statCalls,
    renders,
    last: () => renders.at(-1),
    setResults: (f) => {
      fn = f;
    },
  };
}

test("empty site while signed in shows the install snippet and polls", async () => {
  const t = withTimers({ results: () => EMPTY });
  await t.c.start();
  const html = String(t.last().html);
  assert.match(html, /data-waiting/);
  assert.ok(html.includes(escape('data-site-id="a"')));
  assert.ok(html.includes("https://aaaaa-aa.icp.net"));
  assert.ok(html.includes("https://x.test/tracker.js"));
  assert.equal(t.last().busy, false);
  assert.equal(t.timers.length, 1);
  assert.equal(t.timers[0].ms, 5000);
  // calls: the range, the previous period, then the retention window
  assert.deepEqual(t.statCalls[2], ["a", TODAY - 395, TODAY]);
});

test("the snippet's canister url follows the dashboard's location", async () => {
  const t = withTimers({
    results: () => EMPTY,
    location: { protocol: "http:", host: "rrkah-fqaaa-aaaaa-aaaaq-cai.localhost:8000" },
  });
  await t.c.start();
  const html = String(t.last().html);
  assert.ok(html.includes("http://aaaaa-aa.localhost:8000"));
  assert.ok(!html.includes("aaaaa-aa.icp.net"));
});

test("a check without data keeps waiting; with data it renders the report", async () => {
  const t = withTimers({ results: () => EMPTY });
  await t.c.start();
  await t.timers[0].cb();
  assert.equal(t.timers.length, 2);
  assert.match(String(t.last().html), /data-waiting/);
  t.setResults(() => FULL);
  await t.timers[1].cb();
  assert.match(String(t.last().html), /ledger-cols/);
  assert.equal(t.timers.length, 2);
});

test("empty range but data in the retention window renders the report", async () => {
  const t = withTimers({ results: (n) => (n === 1 ? EMPTY : FULL) });
  await t.c.start();
  assert.match(String(t.last().html), /ledger-cols/);
  assert.equal(t.timers.length, 0);
});

test("anonymous visitor of an empty public site gets the report and no polling", async () => {
  const t = withTimers({ signedIn: false, results: () => EMPTY });
  await t.c.start();
  assert.match(String(t.last().html), /ledger-cols/);
  // the range, the previous period and the baseline
  assert.equal(t.statCalls.length, 3);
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
  assert.match(String(t.last().html), /data-waiting/);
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
  assert.ok(t.last().previous);
  assert.equal(t.calls.filter((x) => x[0] === "stats").length, statsCalls);
  assert.equal(t.urls.at(-1), `/site/?id=a&canister=${CANISTER}&range=7d&metric=sessions`);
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
  assert.equal(t.renders.find((r) => String(r.html).includes("aria-busy")).stats, null);
  assert.equal(t.renders.find((r) => String(r.html).includes("aria-busy")).previous, null);

  const err = setup({
    stats: async () => {
      throw new Error("boom");
    },
  });
  await err.c.start();
  assert.equal(err.last().stats, null);
  assert.equal(err.last().previous, null);

  const notice = setup({ search: "", canisterId: null });
  await notice.c.start();
  assert.equal(notice.last().stats, null);
  assert.equal(notice.last().previous, null);

  const owner = setup({
    signedIn: true,
    path: "/",
    listSites: async () => {
      throw new Error(trapText("notAnOwner"));
    },
  });
  await owner.c.start();
  assert.equal(owner.last().stats, null);
  assert.equal(owner.last().previous, null);

  const create = setup({ signedIn: true, sites: [], path: "/" });
  await create.c.start();
  assert.equal(create.last().stats, null);
  assert.equal(create.last().previous, null);

  const sitesPage = setup({ signedIn: true, path: "/" });
  await sitesPage.c.start();
  assert.equal(sitesPage.last().stats, null);
  assert.equal(sitesPage.last().previous, null);

  const wait = withTimers({ results: () => EMPTY });
  await wait.c.start();
  assert.match(String(wait.last().html), /data-waiting/);
  assert.equal(wait.last().stats, null);
  assert.equal(wait.last().previous, null);
});

const withDays = (site, from, to) => ({ site, from, to, total: { views: 1, sessions: 1, visitors: 1 }, days: [] });

test("a load requests the shown range and the period before it", async () => {
  const t = setup({
    search: `${base}&range=7d`,
    stats: async (site, from, to) => {
      t.calls.push(["stats", site, from, to]);
      return withDays(site, from, to);
    },
  });
  await t.c.start();
  const calls = t.calls.filter((x) => x[0] === "stats");
  assert.deepEqual(calls, [
    ["stats", "a", TODAY - 6, TODAY],
    ["stats", "a", TODAY - 13, TODAY - 7],
    ["stats", "a", TODAY - 395, TODAY],
  ]);
  assert.ok(t.last().stats);
  assert.deepEqual([t.last().previous.from, t.last().previous.to], [TODAY - 13, TODAY - 7]);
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
  assert.equal(t.urls.at(-1), "/site/?id=a&range=7d&metric=views");
  assert.equal(t.gone.at(-1), "/site/?id=b&range=30d&metric=visitors");
});

const callsOf = (t, name) => t.calls.filter((x) => x[0] === name);

test("from/to and calls for every range id", async () => {
  const days = {
    today: [TODAY, TODAY],
    yesterday: [TODAY - 1, TODAY - 1],
    realtime: [TODAY, TODAY],
    mtd: [TODAY - (TODAY % 1), TODAY],
    "7d": [TODAY - 6, TODAY],
    "30d": [TODAY - 29, TODAY],
    "12m": [TODAY - 364, TODAY],
  };
  for (const range of Object.keys(days)) {
    const t = setup({ search: `${base}&range=${range}` });
    await t.c.start();
    const [, , from, to] = callsOf(t, "stats")[0];
    if (range !== "mtd") assert.deepEqual([from, to], days[range], range);
    else {
      assert.ok(from <= to && to === TODAY);
    }
    assert.equal(
      callsOf(t, "stats").length,
      range === "realtime" ? 1 : ["7d", "30d", "mtd"].includes(range) ? 3 : 2,
      range,
    );
    assert.equal(callsOf(t, "hourly").length, range === "today" || range === "yesterday" ? 1 : 0, range);
    assert.equal(callsOf(t, "realtime").length, range === "realtime" ? 1 : 0, range);
  }
  const y = setup({ search: `${base}&range=yesterday` });
  await y.c.start();
  assert.deepEqual(callsOf(y, "hourly")[0], ["hourly", "a", (TODAY - 1) * 24, (TODAY - 1) * 24 + 23]);
  const d = setup({ search: `${base}&range=today` });
  await d.c.start();
  assert.deepEqual(callsOf(d, "hourly")[0], ["hourly", "a", TODAY * 24, TODAY * 24 + 23]);
  const r = setup({ search: `${base}&range=realtime` });
  await r.c.start();
  assert.deepEqual(callsOf(r, "realtime")[0], ["realtime", "a"]);
});

test("hours and realtime are set with the report and null otherwise", async () => {
  const d = setup({ search: `${base}&range=today` });
  await d.c.start();
  assert.equal(d.last().hours.length, 1);
  assert.equal(d.last().realtime, null);
  const r = setup({ search: `${base}&range=realtime` });
  await r.c.start();
  assert.equal(r.last().realtime.live, 3);
  assert.equal(r.last().hours, null);
  const w = setup({ search: `${base}&range=7d` });
  await w.c.start();
  assert.equal(w.last().hours, null);
  assert.equal(w.last().realtime, null);
  await w.c.selectRange("today");
  assert.equal(w.last().hours.length, 1);
  await w.c.selectRange("30d");
  assert.equal(w.last().hours, null);
});

test("the Realtime note is in the html only for Realtime", async () => {
  const note = "The lists show all of today (UTC), not only the last 30 minutes.";
  const r = setup({ search: `${base}&range=realtime` });
  await r.c.start();
  assert.ok(String(r.last().html).includes(`<p class="ledger-note ledger-range-note">${note}</p>`));
  await r.c.selectRange("today");
  assert.ok(!String(r.last().html).includes("ledger-range-note"));
});

test("a failing hourly or realtime call shows the error", async () => {
  const t = setup({
    search: `${base}&range=today`,
    hourly: async () => {
      throw new Error("boom");
    },
  });
  await t.c.start();
  assert.match(String(t.last().html), /boom/);
  assert.equal(t.last().hours, null);
  const r = setup({
    search: `${base}&range=realtime`,
    realtime: async () => {
      throw new Error("rt down");
    },
  });
  await r.c.start();
  assert.match(String(r.last().html), /rt down/);
});

test("the Realtime timer refreshes realtime only, and stops after another range", async () => {
  let n = 0;
  const t = setup({ search: `${base}&range=realtime`, realtime: async (site) => ({ live: ++n, minutes: [] }) });
  await t.c.start();
  const html = String(t.last().html);
  const stats = t.last().stats;
  assert.equal(t.last().realtime.live, 1);
  await t.fire(REALTIME_MS);
  assert.equal(t.last().realtime.live, 2);
  assert.equal(String(t.last().html), html);
  assert.equal(t.last().stats, stats);
  assert.equal(callsOf(t, "stats").length, 1);
  await t.fire(REALTIME_MS);
  assert.equal(t.last().realtime.live, 3);
  await t.c.selectRange("7d");
  const before = n;
  await t.fire(REALTIME_MS);
  assert.equal(n, before);
  assert.equal(t.last().realtime, null);
});

test("a failed Realtime refresh keeps the data and tries again", async () => {
  let n = 0;
  const t = setup({
    search: `${base}&range=realtime`,
    realtime: async () => {
      n++;
      if (n === 2) throw new Error("x");
      return { live: n, minutes: [] };
    },
  });
  await t.c.start();
  await t.fire(REALTIME_MS);
  assert.equal(t.last().realtime.live, 1);
  await t.fire(REALTIME_MS);
  assert.equal(t.last().realtime.live, 3);
});

test("the Realtime timer skips the call while hidden but keeps running", async () => {
  const t = setup({ search: `${base}&range=realtime` });
  await t.c.start();
  t.setVisible(false);
  await t.fire(REALTIME_MS);
  assert.equal(callsOf(t, "realtime").length, 1);
  t.setVisible(true);
  await t.fire(REALTIME_MS);
  assert.equal(callsOf(t, "realtime").length, 2);
});

test("live is fetched on a site page, by the timer and by refreshLive", async () => {
  let n = 0;
  const t = setup({ live: async () => ++n });
  await t.c.start();
  assert.equal(t.last().live, 1);
  await t.fire(LIVE_MS);
  assert.equal(t.last().live, 2);
  await t.c.refreshLive();
  assert.equal(t.last().live, 3);
  t.setVisible(false);
  await t.fire(LIVE_MS);
  await t.c.refreshLive();
  assert.equal(n, 3);
});

test("live is null after a failing call, without an error text", async () => {
  let fail = false;
  const t = setup({
    live: async () => {
      if (fail) throw new Error("no live");
      return 5;
    },
  });
  await t.c.start();
  assert.equal(t.last().live, 5);
  fail = true;
  await t.fire(LIVE_MS);
  assert.equal(t.last().live, null);
  assert.ok(!String(t.last().html).includes("no live"));
});

test("no live call on /sites, and the timers stop there", async () => {
  const t = setup({ path: "/" });
  await t.c.start();
  await t.c.refreshLive();
  assert.equal(callsOf(t, "live").length, 0);
  assert.ok(t.timers.every((x) => !x.on));
});

// A stats call per request that the test settles by hand.
function deferredStats() {
  const pending = [];
  const stats = (site, from, to) =>
    new Promise((resolve, reject) =>
      pending.push({
        resolve: (extra = {}) =>
          resolve({ site, from, to, total: { views: 5, sessions: 3, visitors: 2 }, days: [], ...extra }),
        reject,
      }),
    );
  return { pending, stats };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
async function reportThenPending() {
  const d = deferredStats();
  let n = 0;
  const t = setup({
    stats: (site, from, to) => {
      // Each load asks for the shown period, then the previous one; only the shown period stays pending.
      if (from === TODAY - 395) return Promise.resolve({ site, from, to, total: {}, days: [] });
      const i = n++;
      if (i < 2 || i % 2 === 1)
        return Promise.resolve({ site, from, to, total: { views: 1, sessions: 1, visitors: 1 }, days: [] });
      return d.stats(site, from, to);
    },
  });
  await t.c.start();
  const report = t.last();
  const before = t.renders.length;
  const p = t.c.selectRange("7d");
  await tick();
  return { t, d, report, before, p };
}

test("initial render state has loading false", async () => {
  const t = setup();
  await t.c.start();
  assert.ok(t.renders.length > 0);
  assert.ok(t.renders.every((r) => r.loading === false));
});

test("a range change keeps the report and flags loading", async () => {
  const { t, report, before } = await reportThenPending();
  const last = t.last();
  assert.equal(last.loading, true);
  assert.equal(last.range, "7d");
  assert.equal(last.stats, report.stats);
  assert.equal(String(last.html), String(report.html));
  assert.ok(report.stats);
  assert.ok(t.renders.slice(before).every((r) => !String(r.html).includes("aria-busy")));
});

test("the new report ends loading", async () => {
  const { t, d, report, p } = await reportThenPending();
  d.pending[0].resolve({ paths: [{ key: "/new", views: 5, sessions: 3, visitors: 2 }] });
  await p;
  const last = t.last();
  assert.equal(last.loading, false);
  assert.notEqual(last.stats, report.stats);
  assert.equal(last.stats.total.views, 5);
  assert.notEqual(String(last.html), String(report.html));
});

test("a failed load ends loading with the error", async () => {
  const { t, d, p } = await reportThenPending();
  d.pending[0].reject(new Error("boom"));
  await p;
  const last = t.last();
  assert.equal(last.loading, false);
  assert.equal(last.stats, null);
  assert.ok(String(last.html).includes("boom"));
});

test("a live count during the load keeps loading", async () => {
  const { t, p, d } = await reportThenPending();
  await t.fire(LIVE_MS);
  assert.equal(t.last().loading, true);
  assert.equal(t.last().live, 4);
  d.pending[0].resolve();
  await p;
});

test("without a report, load still shows the Loading panel", async () => {
  let n = 0;
  const t = setup({
    stats: async (site, from, to) => {
      if (n++ === 0) throw new Error("boom");
      return { site, from, to, total: { views: 1, sessions: 1, visitors: 1 }, days: [] };
    },
  });
  await t.c.start();
  const before = t.renders.length;
  await t.c.retry();
  const fresh = t.renders.slice(before);
  assert.ok(String(fresh[0].html).includes("aria-busy"));
  assert.equal(fresh[0].loading, false);
  assert.ok(fresh.every((r) => r.loading === false));
});

test("two range changes in a row: only the second one's stats end up in state", async () => {
  const { t, d, p } = await reportThenPending();
  const p2 = t.c.selectRange("30d");
  await tick();
  assert.equal(t.last().loading, true);
  assert.equal(t.last().range, "30d");
  d.pending[1].resolve({ total: { views: 22, sessions: 1, visitors: 1 } });
  await p2;
  d.pending[0].resolve({ total: { views: 11, sessions: 1, visitors: 1 } });
  await p;
  assert.equal(t.last().stats.total.views, 22);
  assert.equal(t.last().loading, false);
  assert.equal(t.last().range, "30d");
});

test("previous is the period before the shown one, none for realtime", async () => {
  for (const [range, from, to] of [
    ["today", TODAY - 1, TODAY - 1],
    ["yesterday", TODAY - 2, TODAY - 2],
    ["30d", TODAY - 59, TODAY - 30],
  ]) {
    const t = setup({ search: `${base}&range=${range}` });
    await t.c.start();
    assert.deepEqual(callsOf(t, "stats")[1], ["stats", "a", from, to], range);
    assert.deepEqual([t.last().previous.from, t.last().previous.to], [from, to], range);
  }
  const r = setup({ search: `${base}&range=realtime` });
  await r.c.start();
  assert.equal(callsOf(r, "stats").length, 1);
  assert.equal(r.last().previous, null);
});

test("a failing previous request still shows the report with previous null", async () => {
  const t = setup({
    search: `${base}&range=7d`,
    stats: async (site, from, to) => {
      if (to === TODAY - 7) throw new Error("prev down");
      return withDays(site, from, to);
    },
  });
  await t.c.start();
  assert.ok(t.last().stats);
  assert.equal(t.last().previous, null);
  assert.ok(!String(t.last().html).includes("prev down"));
});

test("previous is null while loading and on errors, and cleared by a new load", async () => {
  let fail = false;
  const t = setup({
    search: `${base}&range=7d`,
    stats: async (site, from, to) => {
      if (fail) throw new Error("boom");
      return withDays(site, from, to);
    },
  });
  await t.c.start();
  assert.ok(t.last().previous);
  const n = t.renders.length;
  await t.c.selectRange("30d");
  assert.equal(t.renders[n].previous, null);
  assert.ok(t.last().previous);
  fail = true;
  await t.c.selectRange("7d");
  assert.match(String(t.last().html), /boom/);
  assert.equal(t.last().previous, null);
});

// ---- baseline and dayTop ----
const baselineCalls = (t) => callsOf(t, "stats").filter((x) => x[2] === TODAY - 395);
const DAYS = [{ day: TODAY - 1, views: 1, sessions: 1, visitors: 1, bounces: 0 }];
const baselineStats =
  (t, extra = {}) =>
  async (site, from, to) => {
    t.calls.push(["stats", site, from, to]);
    const base = {
      site,
      from,
      to,
      total: { views: 1, sessions: 1, visitors: 1 },
      days: from === TODAY - 395 ? DAYS : [],
    };
    return { ...base, ...extra };
  };
const withStats = (search, fn) => {
  const t = setup({ search, stats: (...a) => (t.stats ? t.stats(...a) : fn(...a)) });
  t.stats = baselineStats(t);
  return t;
};

test("a 30d load makes one baseline call after the report and renders baseline", async () => {
  const t = withStats(`${base}&range=30d`);
  await t.c.start();
  await tick();
  assert.deepEqual(baselineCalls(t), [["stats", "a", TODAY - 395, TODAY]]);
  assert.equal(callsOf(t, "stats").at(-1)[2], TODAY - 395);
  assert.equal(t.last().baseline, DAYS);
  const i = t.renders.length - 1;
  const report = t.renders[i - 1];
  assert.ok(report.stats);
  assert.equal(report.baseline, null);
  assert.equal(String(t.last().html), String(report.html));
  assert.equal(t.last().stats, report.stats);
});

test("selectRange from 30d to 7d keeps baseline and makes no second baseline call", async () => {
  const t = withStats(`${base}&range=30d`);
  await t.c.start();
  await tick();
  await t.c.selectRange("7d");
  await tick();
  assert.equal(baselineCalls(t).length, 1);
  assert.equal(t.last().baseline, DAYS);
  assert.equal(t.last().range, "7d");
});

test("other ranges and /sites make no baseline call", async () => {
  for (const range of ["today", "yesterday", "realtime", "12m"]) {
    const t = withStats(`${base}&range=${range}`);
    await t.c.start();
    await tick();
    assert.equal(baselineCalls(t).length, 0, range);
    assert.equal(t.last().baseline, null, range);
  }
  const s = setup({ path: "/" });
  await s.c.start();
  await tick();
  assert.equal(baselineCalls(s).length, 0);
  assert.equal(s.last().baseline, null);
});

test("a failing baseline call keeps the report and baseline null", async () => {
  const t = setup({
    search: `${base}&range=30d`,
    stats: async (site, from, to) => {
      if (from === TODAY - 395) throw new Error("nope");
      return withDays(site, from, to);
    },
  });
  await t.c.start();
  await tick();
  assert.ok(t.last().stats);
  assert.equal(t.last().baseline, null);
  assert.ok(!String(t.last().html).includes("nope"));
});

test("a baseline call that resolves after a new start sets nothing", async () => {
  const pending = [];
  const t = setup({
    search: `${base}&range=30d`,
    stats: (site, from, to) =>
      from === TODAY - 395
        ? new Promise((r) => pending.push(() => r({ site, from, to, days: DAYS })))
        : Promise.resolve(withDays(site, from, to)),
  });
  await t.c.start();
  await tick();
  assert.equal(pending.length, 1);
  await t.c.start();
  await tick();
  const n = t.renders.length;
  pending[0]();
  await tick();
  assert.equal(t.renders.length, n);
  assert.equal(t.last().baseline, null);
});

test("dayTop asks for the day, caches past days and not today", async () => {
  const t2 = setup({
    search: `${base}&range=today`,
    stats: async (site, from, to) => {
      t2.calls.push(["stats", site, from, to]);
      return from === to
        ? {
            referrers: [
              { key: "x.com", visitors: 2 },
              { key: "", visitors: 1 },
            ],
            paths: [{ key: "/p", visitors: 3 }],
          }
        : withDays(site, from, to);
    },
  });
  await t2.c.start();
  const renders = t2.renders.length;
  const before = callsOf(t2, "stats").length;
  const a = await t2.c.dayTop(TODAY - 3);
  assert.deepEqual(a, { source: "x.com", page: "/p" });
  assert.deepEqual(callsOf(t2, "stats").slice(before), [["stats", "a", TODAY - 3, TODAY - 3]]);
  await t2.c.dayTop(TODAY - 3);
  assert.equal(callsOf(t2, "stats").length, before + 1);
  await t2.c.dayTop(TODAY);
  await t2.c.dayTop(TODAY);
  assert.equal(callsOf(t2, "stats").length, before + 3);
  assert.equal(t2.renders.length, renders);
});

test("dayTop resolves to null on failure, without a site or client", async () => {
  const t = setup({
    search: `${base}&range=today`,
    stats: async (site, from, to) => {
      if (from === to) throw new Error("x");
      return withDays(site, from, to);
    },
  });
  assert.equal(await t.c.dayTop(TODAY - 1), null);
  await t.c.start();
  assert.equal(await t.c.dayTop(TODAY - 1), null);
  const s = setup({ path: "/" });
  await s.c.start();
  assert.equal(await s.c.dayTop(TODAY - 1), null);
});

test("an owner on /sites sees the canister block after the grid", async () => {
  const t = setup({ signedIn: true, path: "/" });
  await t.c.start();
  const html = String(t.last().html);
  assert.ok(html.includes("data-canister-status"));
  assert.ok(html.includes("1.23 T cycles") && html.includes("50.0 MiB") && html.includes("1.5 KiB"));
  assert.ok(html.indexOf("data-canister-status") > html.indexOf("data-site-grid"));
});

test("a signed-out visitor gets no canister block and no resources call", async () => {
  const t = setup({ path: "/" });
  await t.c.start();
  assert.ok(!String(t.last().html).includes("data-canister-status"));
  assert.ok(!names(t.calls).includes("resources"));
});

test("a rejecting or missing resources leaves the grid and no block", async () => {
  for (const resources of [
    async () => {
      throw new Error("not implemented");
    },
    null,
  ]) {
    const t = setup({ signedIn: true, path: "/", resources });
    await t.c.start();
    const html = String(t.last().html);
    assert.ok(html.includes("data-site-grid"));
    assert.ok(!html.includes("data-canister-status"));
  }
});

test("setQuery and setSort keep the canister block", async () => {
  const t = setup({ signedIn: true, path: "/" });
  await t.c.start();
  t.c.setQuery("a");
  t.c.setSort("name");
  const s = t.last();
  assert.ok(String(s.html).includes("data-canister-status"));
  assert.ok(!String(s.grid).includes("data-canister-status"));
});

test("the site page and the create-first-site screen have no canister block", async () => {
  const a = setup({ signedIn: true, site: "a" });
  await a.c.start();
  assert.ok(!String(a.last().html).includes("data-canister-status"));
  const b = setup({ signedIn: true, path: "/", sites: [] });
  await b.c.start();
  assert.ok(!String(b.last().html).includes("data-canister-status"));
});

test("every render carries an Html in html, including the first", async () => {
  const t = setup({});
  await t.c.start();
  assert.ok(t.renders.length > 0);
  assert.ok(t.renders.every((r) => isHtml(r.html)));
  const sites = setup({ signedIn: true, path: "/", sites: ["alpha", "beta"] });
  await sites.c.start();
  sites.c.setQuery("al");
  assert.ok(sites.renders.every((r) => isHtml(r.html)));
  assert.ok(isHtml(sites.last().grid));
});

test("the note view loads day-7..day+7, writes the address back and drops day with a range", async () => {
  const N = 19990;
  const t = setup({ search: `${base}&range=note&day=${N}` });
  await t.c.start();
  assert.deepEqual(
    t.calls.find(([name]) => name === "stats"),
    ["stats", "a", N - 7, N + 7],
  );
  assert.ok(!names(t.calls).includes("hourly"));
  assert.ok(!names(t.calls).includes("realtime"));
  assert.equal(t.last().range, "note");
  assert.equal(t.last().day, N);
  t.c.selectMetric("views");
  assert.equal(t.urls.at(-1), `/site/?id=a&canister=${CANISTER}&range=note&metric=views&day=${N}`);
  await t.c.selectSite("b");
  assert.equal(t.gone.at(-1), `/site/?id=b&canister=${CANISTER}&range=note&metric=views&day=${N}`);
  await t.c.selectRange("7d");
  assert.equal(t.last().day, null);
  assert.ok(!t.urls.at(-1).includes("day="));
  assert.ok(t.urls.at(-1).includes("range=7d"));
});

test("a range=note in the sites address is not carried into the site links", async () => {
  const t = setup({ search: `${base}&range=note&day=19990`, path: "/" });
  await t.c.start();
  assert.ok(!String(t.last().html).includes("range=note"));
  assert.ok(!String(t.last().html).includes("day="));
});

function fakeNotes(initial = {}, { failFirstSaveWith = null } = {}) {
  const data = new Map(Object.entries(initial));
  const log = [];
  return {
    log,
    list: async (site) => {
      log.push(["list", site]);
      return [...(data.get(site) ?? [])];
    },
    save: async (site, day, text) => {
      log.push(["save", site, day, text]);
      if (failFirstSaveWith) {
        const error = new Error(failFirstSaveWith);
        failFirstSaveWith = null;
        throw error;
      }
      const rest = (data.get(site) ?? []).filter((n) => n.day !== day);
      const next = (text.trim() ? [...rest, { day, text: text.trim() }] : rest).sort((a, b) => a.day - b.day);
      data.set(site, next);
      return next;
    },
  };
}

test("owner is true for a signed-in owner and false before start finishes", async () => {
  const d = deferredStats();
  const store = fakeNotes();
  const t = setup({ signedIn: true, notes: store, stats: d.stats });
  const p = t.c.start();
  await tick();
  assert.equal(d.pending.length, 2);
  assert.ok(t.renders.every((state) => state.owner === false));
  assert.deepEqual(await t.c.saveNote(1, "x"), { error: "Only owners can change notes." });
  assert.deepEqual(store.log, [["list", "a"]]);
  for (const request of d.pending) request.resolve();
  await p;
  assert.equal(t.last().owner, true);
});

test("owner is false when signed out, when listSites fails and after signOut", async () => {
  const out = setup({ notes: fakeNotes() });
  await out.c.start();
  assert.equal(out.last().owner, false);
  const bad = setup({
    signedIn: true,
    listSites: async () => {
      throw new Error("caller is not an owner");
    },
  });
  await bad.c.start();
  assert.equal(bad.last().owner, false);
  const t = setup({ signedIn: true });
  await t.c.start();
  assert.equal(t.last().owner, true);
  await t.c.signOut();
  assert.equal(t.last().owner, false);
});

test("notes are listed for the site, also signed out, and kept across range and metric changes", async () => {
  const store = fakeNotes({ a: [{ day: 5, text: "x" }] });
  const t = setup({ notes: store });
  await t.c.start();
  assert.deepEqual(store.log, [["list", "a"]]);
  assert.deepEqual(t.last().notes, [{ day: 5, text: "x" }]);
  await t.c.selectRange("7d");
  t.c.selectMetric("views");
  assert.deepEqual(t.last().notes, [{ day: 5, text: "x" }]);
  assert.equal(store.log.length, 1);
});

test("notes are [] on /sites and when list fails", async () => {
  const store = fakeNotes({ a: [{ day: 5, text: "x" }] });
  const t = setup({ notes: store, path: "/" });
  await t.c.start();
  assert.deepEqual(t.last().notes, []);
  assert.equal(store.log.length, 0);
  const bad = setup({
    notes: {
      list: async () => {
        throw new Error("no");
      },
      save: async () => [],
    },
  });
  await bad.c.start();
  assert.deepEqual(bad.last().notes, []);
});

test("saveNote saves for an owner, updates notes, clears noteError and does not reload stats", async () => {
  const store = fakeNotes();
  const t = setup({ signedIn: true, notes: store });
  await t.c.start();
  const before = names(t.calls).filter((n) => n === "stats").length;
  assert.deepEqual(await t.c.saveNote(7, " hi "), {});
  assert.deepEqual(t.last().notes, [{ day: 7, text: "hi" }]);
  assert.equal(t.last().noteError, "");
  assert.deepEqual(await t.c.saveNote(7, ""), {});
  assert.deepEqual(t.last().notes, []);
  assert.equal(names(t.calls).filter((n) => n === "stats").length, before);
});

test("a rejected save keeps notes and sets noteError until a successful save", async () => {
  const store = fakeNotes(
    { a: [{ day: 1, text: "k" }] },
    { failFirstSaveWith: "A note can have at most 200 characters." },
  );
  const t = setup({ signedIn: true, notes: store });
  await t.c.start();
  const r = await t.c.saveNote(2, "x");
  assert.deepEqual(r, { error: "A note can have at most 200 characters." });
  assert.equal(t.last().noteError, "A note can have at most 200 characters.");
  assert.deepEqual(t.last().notes, [{ day: 1, text: "k" }]);
  assert.deepEqual(await t.c.saveNote(1, "updated"), {});
  assert.equal(t.last().noteError, "");
  assert.deepEqual(t.last().notes, [{ day: 1, text: "updated" }]);
});

test("a non-owner saveNote is refused without calling the store", async () => {
  const store = fakeNotes();
  const t = setup({ notes: store });
  await t.c.start();
  assert.deepEqual(await t.c.saveNote(1, "x"), { error: "Only owners can change notes." });
  assert.ok(!store.log.some(([n]) => n === "save"));
});

for (const failed of [false, true]) {
  test(`a ${failed ? "failed" : "successful"} save after the site changed is ignored`, async () => {
    const pending = Promise.withResolvers();
    const next = [{ day: 4, text: "site b" }];
    const store = fakeNotes({ b: next });
    let id = "a";
    const t = setup({ signedIn: true, search: () => `?id=${id}`, notes: { ...store, save: () => pending.promise } });
    await t.c.start();
    const p = t.c.saveNote(3, "late");
    id = "b";
    await t.c.start();
    if (failed) pending.reject(new Error("late error"));
    else pending.resolve([{ day: 3, text: "late" }]);
    assert.deepEqual(await p, {});
    assert.deepEqual(t.last().notes, next);
    assert.equal(t.last().noteError, "");
  });
}

test("the default store lists nothing and refuses saves", async () => {
  const t = setup({ signedIn: true });
  await t.c.start();
  assert.deepEqual(t.last().notes, []);
  assert.deepEqual(await t.c.saveNote(1, "x"), { error: "This browser does not allow notes to be saved." });
  assert.equal(t.last().noteError, "This browser does not allow notes to be saved.");
});
