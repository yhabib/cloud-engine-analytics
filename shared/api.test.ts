import { expect, test } from "vitest";
import { IDL } from "@icp-sdk/core/candid";
import { createClient, idlFactory, sharedAgent } from "./api.ts";
import type { Identity } from "@icp-sdk/core/agent";
import { trapText } from "./fixtures/errors.mjs";

const row = (key) => ({ key, views: 3n, sessions: 2n, visitors: 1n });
const pageRow = (key) => ({ key, views: 5n, sessions: 3n, exits: 2n, bounces: 1n });
const fullStats = {
  site: "s1",
  from: 10n,
  to: 20n,
  total: { views: 9n, sessions: 5n, visitors: 4n, bounces: 2n },
  days: [{ day: 10n, views: 9n, sessions: 5n, visitors: 4n, bounces: 3n }],
  paths: [row("/")],
  referrers: [row("r")],
  utmSources: [row("u")],
  utmMediums: [row("email")],
  utmCampaigns: [row("launch")],
  refs: [row("partner")],
  devices: [row("d")],
  browsers: [row("b")],
  oses: [row("o")],
  languages: [row("en")],
  timeZones: [row("Europe/Paris")],
  countries: [row("FR")],
  events: [{ name: "signup", count: 7n, visitors: 5n }],
  eventDays: [{ day: 20000n, name: "signup", count: 7n, visitors: 5n }],
  durations: [{ day: 20000n, seconds: 92n }],
  rejected: 4n,
  engagement: [{ key: "/", seconds: 90n, depth: 150n, count: 3n }],
  pages: [pageRow("/")],
  exitPages: [pageRow("/bye")],
};

function hasBigInt(v) {
  if (typeof v === "bigint") return true;
  if (v && typeof v === "object") return Object.values(v).some(hasBigInt);
  return false;
}

test("stats converts every BigInt to Number and gets BigInt arguments", async () => {
  let args;
  const actor = {
    stats: async (...a) => {
      args = a;
      return { ok: fullStats };
    },
  };
  const out = await createClient({ actor }).stats("s1", 10, 20);
  expect(args).toStrictEqual(["s1", 10n, 20n]);
  expect(!hasBigInt(out)).toBeTruthy();
  expect(out.total).toStrictEqual({ views: 9, sessions: 5, visitors: 4, bounces: 2 });
  expect(out.days).toStrictEqual([{ day: 10, views: 9, sessions: 5, visitors: 4, bounces: 3 }]);
  expect(out.countries).toStrictEqual([{ key: "FR", views: 3, sessions: 2, visitors: 1 }]);
  expect(out.timeZones).toStrictEqual([{ key: "Europe/Paris", views: 3, sessions: 2, visitors: 1 }]);
  for (const k of [
    "paths",
    "referrers",
    "utmSources",
    "utmMediums",
    "utmCampaigns",
    "refs",
    "devices",
    "browsers",
    "oses",
    "languages",
    "timeZones",
    "countries",
  ]) {
    expect(
      out[k].every((r) => !("bounces" in r)),
      k,
    ).toBeTruthy();
  }
  expect(out.events).toStrictEqual([{ name: "signup", count: 7, visitors: 5 }]);
  expect(out.eventDays).toStrictEqual([{ day: 20000, name: "signup", count: 7, visitors: 5 }]);
  expect(out.durations).toStrictEqual([{ day: 20000, seconds: 92 }]);
  expect(out.from).toBe(10);
  expect(out.to).toBe(20);
  expect(out.site).toBe("s1");
  expect(out.rejected).toBe(4);
  expect(out.engagement).toStrictEqual([{ key: "/", seconds: 90, depth: 150, count: 3 }]);
  expect(out.pages).toStrictEqual([{ key: "/", views: 5, sessions: 3, exits: 2, bounces: 1 }]);
  expect(out.exitPages).toStrictEqual([{ key: "/bye", views: 5, sessions: 3, exits: 2, bounces: 1 }]);
  for (const r of [...out.pages, ...out.exitPages]) {
    expect(Object.keys(r).sort()).toStrictEqual(["bounces", "exits", "key", "sessions", "views"]);
    expect(["views", "sessions", "exits", "bounces"].every((k) => typeof r[k] === "number")).toBeTruthy();
  }
});

test("listSites returns SiteInfo", async () => {
  const actor = {
    list_sites: async () => ({
      ok: [
        { id: "a", origins: ["https://a.example"], isPublic: true, pathPatterns: ["/proposal/:id"] },
        { id: "b", origins: [], isPublic: false },
      ],
    }),
  };
  expect(await createClient({ actor }).listSites()).toStrictEqual([
    { id: "a", origins: ["https://a.example"], isPublic: true, pathPatterns: ["/proposal/:id"] },
    { id: "b", origins: [], isPublic: false, pathPatterns: [] },
  ]);
});

test("setPathPatterns passes its arguments and resolves to undefined", async () => {
  const calls = [];
  const actor = { set_path_patterns: async (...a) => (calls.push(a), { ok: null }) };
  expect(await createClient({ actor }).setPathPatterns("s1", ["/a/:id"])).toBe(undefined);
  expect(calls).toStrictEqual([["s1", ["/a/:id"]]]);
});

test("setPathPatterns keeps the trap text as the Error message", async () => {
  const actor = {
    set_path_patterns: async () => {
      throw new Error("Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: invalid path pattern: /x\n");
    },
  };
  await expect(createClient({ actor }).setPathPatterns("s1", ["/x"])).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "invalid path pattern: /x",
  );
});

test("idlFactory has set_path_patterns as an update and pathPatterns in SiteInfo", () => {
  const f = idlFactory({ IDL })._fields.find(([name]) => name === "set_path_patterns")?.[1];
  expect(f).toBeTruthy();
  expect(f.annotations).toStrictEqual([]);
  expect(f.argTypes.length).toBe(2);
  expect(f.retTypes.length).toBe(1);
});

test("idlFactory has set_goals as an update and list_goals as a query", () => {
  const fields = idlFactory({ IDL })._fields;
  const set = fields.find(([name]) => name === "set_goals")?.[1];
  const list = fields.find(([name]) => name === "list_goals")?.[1];
  expect(set.annotations).toStrictEqual([]);
  expect(set.argTypes.length).toBe(2);
  expect(set.retTypes.length).toBe(1);
  expect(list.annotations).toStrictEqual(["query"]);
  expect(list.argTypes.length).toBe(1);
  expect(list.retTypes.length).toBe(1);
});

test("setGoals converts currency to an opt and passes the kind through", async () => {
  const calls = [];
  const actor = { set_goals: async (...a) => (calls.push(a), { ok: null }) };
  const goals = [
    { name: "Buy", kind: { event: "buy" }, currency: "EUR" },
    { name: "Docs", kind: { path: "/docs/*" }, currency: null },
  ];
  expect(await createClient({ actor }).setGoals("s1", goals)).toBe(undefined);
  expect(calls).toStrictEqual([
    [
      "s1",
      [
        { name: "Buy", kind: { event: "buy" }, currency: ["EUR"] },
        { name: "Docs", kind: { path: "/docs/*" }, currency: [] },
      ],
    ],
  ]);
});

test("listGoals converts an opt currency to a string or null", async () => {
  const actor = {
    list_goals: async (...a) => {
      expect(a).toStrictEqual(["s1"]);
      return {
        ok: [
          { name: "Buy", kind: { event: "buy" }, currency: ["EUR"] },
          { name: "Docs", kind: { path: "/docs/*" }, currency: [] },
        ],
      };
    },
  };
  expect(await createClient({ actor }).listGoals("s1")).toStrictEqual([
    { name: "Buy", kind: { event: "buy" }, currency: "EUR" },
    { name: "Docs", kind: { path: "/docs/*" }, currency: null },
  ]);
});

test("setGoals and listGoals throw the err text", async () => {
  const c = createClient({
    actor: { set_goals: async () => ({ err: "too many goals" }), list_goals: async () => ({ err: "not authorized" }) },
  });
  await expect(c.setGoals("s", [])).rejects.toSatisfy((e) => e instanceof Error && e.message === "too many goals");
  await expect(c.listGoals("s")).rejects.toSatisfy((e) => e instanceof Error && e.message === "not authorized");
});

test("idlFactory has set_funnels as an update and list_funnels as a query", () => {
  const fields = idlFactory({ IDL })._fields;
  const set = fields.find(([name]) => name === "set_funnels")?.[1];
  const list = fields.find(([name]) => name === "list_funnels")?.[1];
  expect(set.annotations).toStrictEqual([]);
  expect(set.argTypes.length).toBe(2);
  expect(set.retTypes.length).toBe(1);
  expect(list.annotations).toStrictEqual(["query"]);
  expect(list.argTypes.length).toBe(1);
  expect(list.retTypes.length).toBe(1);
});

const FUNNELS = [
  { name: "Buy", steps: [{ path: "/pricing" }, { event: "buy" }] },
  { name: "Docs", steps: [{ path: "/docs/*" }, { path: "/docs/start" }, { event: "signup" }] },
];

test("setFunnels passes the steps through", async () => {
  const calls = [];
  const actor = { set_funnels: async (...a) => (calls.push(a), { ok: null }) };
  expect(await createClient({ actor }).setFunnels("s1", FUNNELS)).toBe(undefined);
  expect(calls).toStrictEqual([["s1", FUNNELS]]);
});

test("listFunnels returns the funnels", async () => {
  const actor = {
    list_funnels: async (...a) => {
      expect(a).toStrictEqual(["s1"]);
      return { ok: FUNNELS };
    },
  };
  expect(await createClient({ actor }).listFunnels("s1")).toStrictEqual(FUNNELS);
});

test("setFunnels and listFunnels throw the err text", async () => {
  const c = createClient({
    actor: {
      set_funnels: async () => ({ err: "too many funnels" }),
      list_funnels: async () => ({ err: "not authorized" }),
    },
  });
  await expect(c.setFunnels("s", [])).rejects.toSatisfy((e) => e instanceof Error && e.message === "too many funnels");
  await expect(c.listFunnels("s")).rejects.toSatisfy((e) => e instanceof Error && e.message === "not authorized");
});

test("idlFactory has funnel as a query with five arguments and one result", () => {
  const f = idlFactory({ IDL })._fields.find(([name]) => name === "funnel")?.[1];
  expect(f.annotations).toStrictEqual(["query"]);
  expect(f.argTypes.length).toBe(5);
  expect(f.retTypes.length).toBe(1);
});

test("funnel passes BigInt range and filters, and maps the reply to numbers", async () => {
  const filters = [{ dimension: "country", keys: ["CH"] }];
  const raw = [{ dimension: "country", keys: ["CH"], op: [] }];
  const actor = {
    funnel: async (...a) => {
      expect(a).toStrictEqual(["s1", "Buy", 10n, 12n, raw]);
      return { ok: { firstDay: [11n], partial: true, visitors: [5n, 3n, 1n] } };
    },
  };
  expect(await createClient({ actor }).funnel("s1", "Buy", 10, 12, filters)).toStrictEqual({
    firstDay: 11,
    partial: true,
    visitors: [5, 3, 1],
  });
  const empty = { funnel: async () => ({ ok: { firstDay: [], partial: false, visitors: [0n, 0n] } }) };
  expect(await createClient({ actor: empty }).funnel("s1", "Buy", 1, 2, [])).toStrictEqual({
    firstDay: null,
    partial: false,
    visitors: [0, 0],
  });
});

test("funnel throws the err text", async () => {
  const c = createClient({ actor: { funnel: async () => ({ err: "unknown funnel" }) } });
  await expect(c.funnel("s", "x", 1, 2, [])).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "unknown funnel",
  );
});

test("idlFactory has conversions as a query with four arguments and one result", () => {
  const f = idlFactory({ IDL })._fields.find(([name]) => name === "conversions")?.[1];
  expect(f.annotations).toStrictEqual(["query"]);
  expect(f.argTypes.length).toBe(4);
  expect(f.retTypes.length).toBe(1);
});

test("conversions gets BigInt from/to and the filters as given, and maps the reply", async () => {
  let args;
  const filters = [{ dimension: "goal", keys: ["Buy"] }];
  const actor = {
    conversions: async (...a) => {
      args = a;
      return {
        ok: {
          firstDay: a[1] === 10n ? [] : [7n],
          partial: true,
          visitors: 12n,
          goals: [
            { name: "Buy", conversions: 5n, visitors: 3n, currency: ["USD"], revenue: [59970n], revenueCount: [3n] },
            { name: "Read", conversions: 2n, visitors: 1n, currency: [], revenue: [], revenueCount: [] },
          ],
        },
      };
    },
  };
  const c = createClient({ actor });
  const none = await c.conversions("s1", 10, 20, filters);
  expect(args).toStrictEqual(["s1", 10n, 20n, [{ ...filters[0], op: [] }]]);
  expect(none).toStrictEqual({
    firstDay: null,
    partial: true,
    visitors: 12,
    goals: [
      { name: "Buy", conversions: 5, visitors: 3, currency: "USD", revenue: 59970, revenueCount: 3 },
      { name: "Read", conversions: 2, visitors: 1, currency: null, revenue: null, revenueCount: null },
    ],
  });
  expect((await c.conversions("s1", 11, 20, [])).firstDay).toBe(7);
});

test("idlFactory has event_props as a query with five arguments and one result", () => {
  const f = idlFactory({ IDL })._fields.find(([name]) => name === "event_props")?.[1];
  expect(f.annotations).toStrictEqual(["query"]);
  expect(f.argTypes.length).toBe(5);
  expect(f.retTypes.length).toBe(1);
});

test("eventProps gets BigInt from/to, the event and the filters, and maps the reply", async () => {
  let args;
  const filters = [{ dimension: "prop:plan", keys: ["pro"] }];
  const actor = {
    event_props: async (...a) => {
      args = a;
      return {
        ok: {
          firstDay: a[1] === 10n ? [] : [7n],
          partial: true,
          props: [{ name: "plan", values: [{ value: "pro", count: 5n, visitors: 3n }] }],
        },
      };
    },
  };
  const c = createClient({ actor });
  const none = await c.eventProps("s1", 10, 20, "signup", filters);
  expect(args).toStrictEqual(["s1", 10n, 20n, "signup", [{ ...filters[0], op: [] }]]);
  expect(none).toStrictEqual({
    firstDay: null,
    partial: true,
    props: [{ name: "plan", values: [{ value: "pro", count: 5, visitors: 3 }] }],
  });
  expect((await c.eventProps("s1", 11, 20, "signup", [])).firstDay).toBe(7);
});

test("eventProps throws the err text", async () => {
  const actor = { event_props: async () => ({ err: "invalid filter" }) };
  await expect(createClient({ actor }).eventProps("s", 1, 2, "e", [])).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "invalid filter",
  );
});

test("conversions throws the err text", async () => {
  const actor = { conversions: async () => ({ err: "range too large for a filter" }) };
  await expect(createClient({ actor }).conversions("s", 1, 2, [])).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "range too large for a filter",
  );
});

test("filteredStats gets BigInt from/to and the filters as given, and maps the reply", async () => {
  let args;
  const hour = { hour: 480000n, views: 2n, sessions: 1n, visitors: 1n, bounces: 0n };
  const reply = (firstDay) => ({
    ...fullStats,
    firstDay,
    partial: true,
    hours: [hour],
    eventDays: undefined,
    rejected: undefined,
    engagement: undefined,
  });
  const filters = [{ dimension: "path", keys: ["/a", "/b"] }];
  const actor = {
    filtered_stats: async (...a) => {
      args = a;
      return { ok: reply(a[1] === 10n ? [] : [7n]) };
    },
  };
  const c = createClient({ actor });
  const none = await c.filteredStats("s1", 10, 20, filters);
  expect(args).toStrictEqual(["s1", 10n, 20n, [{ ...filters[0], op: [] }], []]);
  expect(none.firstDay).toBeNull();
  expect(none.partial).toBe(true);
  expect(!hasBigInt(none)).toBeTruthy();
  expect(none.hours).toStrictEqual([{ hour: 480000, views: 2, sessions: 1, visitors: 1, bounces: 0 }]);
  expect(none.total).toStrictEqual({ views: 9, sessions: 5, visitors: 4, bounces: 2 });
  expect(none.exitPages).toStrictEqual([{ key: "/bye", views: 5, sessions: 3, exits: 2, bounces: 1 }]);
  expect(none.events).toStrictEqual([{ name: "signup", count: 7, visitors: 5 }]);
  expect(none.durations).toStrictEqual([{ day: 20000, seconds: 92 }]);
  expect(none).not.toHaveProperty("eventDays");
  expect(none).not.toHaveProperty("rejected");
  expect(none).not.toHaveProperty("engagement");
  const some = await c.filteredStats("s1", 11, 20, []);
  expect(some.firstDay).toBe(7);
  await c.filteredStats("s1", 11, 20, [], true);
  expect(args).toStrictEqual(["s1", 11n, 20n, [], [true]]);
  await c.filteredStats("s1", 11, 20, [], false);
  expect(args).toStrictEqual(["s1", 11n, 20n, [], []]);
});

test("filteredStats throws the err text", async () => {
  const actor = { filtered_stats: async () => ({ err: "invalid filter" }) };
  await expect(createClient({ actor }).filteredStats("s", 1, 2, [])).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "invalid filter",
  );
});

test("an err of a read method becomes an Error with exactly that message", async () => {
  const actor = { stats: async () => ({ err: trapText("notAuthorized") }) };
  await expect(createClient({ actor }).stats("s", 1, 2)).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === trapText("notAuthorized"),
  );
});

test("an err of a unit method becomes an Error with exactly that message", async () => {
  const actor = { remove_owner: async () => ({ err: "cannot remove the last owner" }) };
  await expect(createClient({ actor }).removeOwner(P1)).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "cannot remove the last owner",
  );
});

test("a denied listSites rejects with an Error whose message is not an owner", async () => {
  const actor = { list_sites: async () => ({ err: trapText("notAnOwner") }) };
  await expect(createClient({ actor }).listSites()).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === trapText("notAnOwner"),
  );
});

test("every method that returns a Result throws the err text", async () => {
  const err = async () => ({ err: "boom" });
  const actor = {
    stats: err,
    filtered_stats: err,
    hourly: err,
    overview: err,
    realtime: err,
    live: err,
    list_sites: err,
    add_site: err,
    remove_site: err,
    set_site_public: err,
    delete_site_data: err,
    get_owners: err,
    add_owner: err,
    remove_owner: err,
  };
  const c = createClient({ actor });
  const calls = [
    () => c.stats("s", 1, 2),
    () => c.filteredStats("s", 1, 2, []),
    () => c.hourly("s", 1, 2),
    () => c.overview(1, 2),
    () => c.realtime("s"),
    () => c.live("s"),
    () => c.listSites(),
    () => c.addSite("s", []),
    () => c.removeSite("s"),
    () => c.setSitePublic("s", true),
    () => c.deleteSiteData("s"),
    () => c.getOwners(),
    () => c.addOwner(P1),
    () => c.removeOwner(P1),
  ];
  for (const call of calls) await expect(call()).rejects.toSatisfy((e) => e instanceof Error && e.message === "boom");
});

test("a rejected call is still turned into an Error by toError", async () => {
  const actor = {
    stats: async () => {
      throw new Error("Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: out of cycles\n  Error code: X");
    },
  };
  await expect(createClient({ actor }).stats("s", 1, 2)).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "out of cycles",
  );
});

test("listPublicSites passes IDs through", async () => {
  const actor = { list_public_sites: async () => ["a", "b"] };
  expect(await createClient({ actor }).listPublicSites()).toStrictEqual(["a", "b"]);
});

test("a trap message is kept in the thrown Error", async () => {
  const actor = {
    stats: async () => {
      throw new Error(
        "The replica returned a rejection error:\n  Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: " +
          trapText("notAnOwner") +
          "\n  Error code: IC0503",
      );
    },
    list_sites: async () => {
      throw new Error(trapText("unknownSite"));
    },
  };
  const c = createClient({ actor });
  await expect(c.stats("s", 1, 2)).rejects.toSatisfy(
    (e) => e instanceof Error && e.message.includes(trapText("notAnOwner")),
  );
  await expect(c.listSites()).rejects.toMatchObject({ message: trapText("unknownSite") });
});

const P1 = "aaaaa-aa";
const P2 = "2vxsx-fae";

test("site methods call the right actor method with the right arguments", async () => {
  const calls = [];
  const rec =
    (name) =>
    async (...a) => {
      calls.push([name, ...a]);
      return { ok: null };
    };
  const actor = {
    add_site: rec("add_site"),
    remove_site: rec("remove_site"),
    set_site_public: rec("set_site_public"),
    delete_site_data: rec("delete_site_data"),
  };
  const c = createClient({ actor });
  expect(await c.addSite("s1", ["https://a.com"])).toBe(undefined);
  await c.removeSite("s1");
  await c.setSitePublic("s1", true);
  await c.deleteSiteData("s1");
  expect(calls).toStrictEqual([
    ["add_site", "s1", ["https://a.com"]],
    ["remove_site", "s1"],
    ["set_site_public", "s1", true],
    ["delete_site_data", "s1"],
  ]);
});

test("getOwners returns principal text", async () => {
  const { Principal } = await import("@icp-sdk/core/principal");
  const actor = { get_owners: async () => ({ ok: [Principal.fromText(P1), Principal.fromText(P2)] }) };
  expect(await createClient({ actor }).getOwners()).toStrictEqual([P1, P2]);
});

test("addOwner and removeOwner pass Principal objects", async () => {
  const calls = [];
  const actor = {
    add_owner: async (p) => (calls.push(["add", p]), { ok: null }),
    remove_owner: async (p) => (calls.push(["remove", p]), { ok: null }),
  };
  const c = createClient({ actor });
  await c.addOwner(P1);
  await c.removeOwner(P2);
  expect(calls[0][0]).toBe("add");
  expect(calls[0][1].toText()).toBe(P1);
  expect(typeof calls[0][1]).toBe("object");
  expect(calls[1][0]).toBe("remove");
  expect(calls[1][1].toText()).toBe(P2);
});

test("an invalid principal rejects and does not call the actor", async () => {
  let called = 0;
  const actor = { add_owner: async () => called++, remove_owner: async () => called++ };
  const c = createClient({ actor });
  await expect(c.addOwner("not a principal")).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "invalid principal",
  );
  await expect(c.removeOwner("")).rejects.toSatisfy((e) => e.message === "invalid principal");
  expect(called).toBe(0);
});

test("trap messages are kept by the settings methods", async () => {
  const trap = async () => {
    throw new Error(
      "Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: cannot remove the last owner\n  Error code: X",
    );
  };
  const c = createClient({ actor: { remove_owner: trap, add_site: trap, get_owners: trap } });
  await expect(c.removeOwner(P1)).rejects.toSatisfy((e) => e.message === "cannot remove the last owner");
  await expect(c.addSite("s", [])).rejects.toThrow(/cannot remove the last owner/);
  await expect(c.getOwners()).rejects.toThrow(/cannot remove the last owner/);
});

test("listViewers passes the site and returns principal text", async () => {
  const { Principal } = await import("@icp-sdk/core/principal");
  let args;
  const actor = {
    list_viewers: async (...a) => {
      args = a;
      return { ok: [Principal.fromText(P1), Principal.fromText(P2)] };
    },
  };
  expect(await createClient({ actor }).listViewers("s1")).toStrictEqual([P1, P2]);
  expect(args).toStrictEqual(["s1"]);
});

test("addViewer and removeViewer pass the site and a Principal object", async () => {
  const calls = [];
  const actor = {
    add_viewer: async (...a) => (calls.push(["add", ...a]), { ok: null }),
    remove_viewer: async (...a) => (calls.push(["remove", ...a]), { ok: null }),
  };
  const c = createClient({ actor });
  expect(await c.addViewer("s1", P1)).toBe(undefined);
  await c.removeViewer("s2", P2);
  expect(calls[0][0]).toBe("add");
  expect(calls[0][1]).toBe("s1");
  expect(typeof calls[0][2]).toBe("object");
  expect(calls[0][2].toText()).toBe(P1);
  expect(calls[1][0]).toBe("remove");
  expect(calls[1][1]).toBe("s2");
  expect(calls[1][2].toText()).toBe(P2);
});

test("an invalid viewer principal rejects and does not call the actor", async () => {
  let called = 0;
  const actor = {
    add_viewer: async () => (called++, { ok: null }),
    remove_viewer: async () => (called++, { ok: null }),
  };
  const c = createClient({ actor });
  await expect(c.addViewer("s", "not a principal")).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === "invalid principal",
  );
  await expect(c.removeViewer("s", "")).rejects.toSatisfy((e) => e.message === "invalid principal");
  expect(called).toBe(0);
});

test("trap messages are kept by the viewer methods", async () => {
  const trap = (text) => async () => {
    throw new Error(`Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: ${text}\n  Error code: X`);
  };
  const c = createClient({
    actor: {
      add_viewer: trap("invalid viewer"),
      remove_viewer: trap(trapText("notAnOwner")),
      list_viewers: trap(trapText("notAnOwner")),
    },
  });
  await expect(c.addViewer("s", P1)).rejects.toSatisfy((e) => e instanceof Error && e.message === "invalid viewer");
  await expect(c.removeViewer("s", P1)).rejects.toSatisfy((e) => e.message === trapText("notAnOwner"));
  await expect(c.listViewers("s")).rejects.toSatisfy((e) => e.message === trapText("notAnOwner"));
});

test("idlFactory has list_viewers as a query and add/remove_viewer as updates", () => {
  const fields = idlFactory({ IDL })._fields;
  const get = (n) => fields.find(([name]) => name === n)?.[1];
  expect(get("list_viewers")?.annotations).toStrictEqual(["query"]);
  expect(get("add_viewer")?.annotations).toStrictEqual([]);
  expect(get("remove_viewer")?.annotations).toStrictEqual([]);
});

test("live passes the site through and returns a Number", async () => {
  let args;
  const actor = {
    live: async (...a) => {
      args = a;
      return { ok: 3n };
    },
  };
  const out = await createClient({ actor }).live("s1");
  expect(args).toStrictEqual(["s1"]);
  expect(typeof out).toBe("number");
  expect(out).toBe(3);
});

test("live rejects with the trap text", async () => {
  const actor = {
    live: async () => {
      throw new Error("Reject text: Canister trapped: " + trapText("notAuthorized"));
    },
  };
  await expect(createClient({ actor }).live("s1")).rejects.toSatisfy((e) => {
    expect(e instanceof Error).toBeTruthy();
    expect(e.message).toBe(trapText("notAuthorized"));
    return true;
  });
});

test("idlFactory has a live query method", () => {
  const live = idlFactory({ IDL })._fields.find(([name]) => name === "live")?.[1];
  expect(live).toBeTruthy();
  expect(live.annotations).toStrictEqual(["query"]);
});

test("idlFactory has raw_hit_days as a query with one argument", () => {
  const f = idlFactory({ IDL })._fields.find(([name]) => name === "raw_hit_days")?.[1];
  expect(f).toBeTruthy();
  expect(f.annotations).toStrictEqual(["query"]);
  expect(f.argTypes.length).toBe(1);
});

test("hourly passes BigInt arguments and returns only Numbers", async () => {
  let args;
  const actor = {
    hourly: async (...a) => {
      args = a;
      return { ok: [{ hour: 5n, views: 4n, sessions: 3n, visitors: 2n, bounces: 1n }] };
    },
  };
  const out = await createClient({ actor }).hourly("s1", 5, 9);
  expect(args).toStrictEqual(["s1", 5n, 9n]);
  expect(!hasBigInt(out)).toBeTruthy();
  expect(out).toStrictEqual([{ hour: 5, views: 4, sessions: 3, visitors: 2, bounces: 1 }]);
});

test("realtime passes the site and returns only Numbers", async () => {
  let args;
  const actor = {
    realtime: async (...a) => {
      args = a;
      return { ok: { live: 2n, minutes: [{ minute: 7n, views: 3n, visitors: 1n }] } };
    },
  };
  const out = await createClient({ actor }).realtime("s1");
  expect(args).toStrictEqual(["s1"]);
  expect(!hasBigInt(out)).toBeTruthy();
  expect(out).toStrictEqual({ live: 2, minutes: [{ minute: 7, views: 3, visitors: 1 }] });
});

test("hourly and realtime reject with the trap text", async () => {
  const trap = async () => {
    throw new Error("Call failed:\n  Reject text: Canister trapped: " + trapText("notAuthorized") + "\n");
  };
  const client = createClient({ actor: { hourly: trap, realtime: trap } });
  await expect(client.hourly("s1", 1, 2)).rejects.toMatchObject({ message: trapText("notAuthorized") });
  await expect(client.realtime("s1")).rejects.toMatchObject({ message: trapText("notAuthorized") });
});

test("overview passes BigInt arguments and returns only Numbers", async () => {
  let args;
  const actor = {
    overview: async (...a) => {
      args = a;
      return {
        ok: [
          { site: "s1", hours: [{ hour: 5n, views: 4n, sessions: 3n, visitors: 2n, bounces: 1n }] },
          { site: "s2", hours: [] },
        ],
      };
    },
  };
  const out = await createClient({ actor }).overview(10, 20);
  expect(args).toStrictEqual([10n, 20n]);
  expect(!hasBigInt(out)).toBeTruthy();
  expect(out).toStrictEqual([
    { site: "s1", hours: [{ hour: 5, views: 4, sessions: 3, visitors: 2, bounces: 1 }] },
    { site: "s2", hours: [] },
  ]);
});

test("overview rejects with the trap text", async () => {
  const actor = {
    overview: async () => {
      throw new Error("Call failed:\n  Reject text: Canister trapped: " + trapText("invalidRange") + "\n");
    },
  };
  await expect(createClient({ actor }).overview(2, 1)).rejects.toMatchObject({ message: trapText("invalidRange") });
});

test("version returns the actor's text unchanged", async () => {
  const actor = {
    version: async (...args) => {
      expect(args).toStrictEqual([]);
      return "1.2.3-rc.1";
    },
  };
  expect(await createClient({ actor }).version()).toBe("1.2.3-rc.1");
});

test("resources converts BigInt fields to Numbers", async () => {
  let called = 0;
  const actor = {
    resources: async (...a) => {
      called++;
      expect(a).toStrictEqual([]);
      return {
        ok: {
          cycles: 1_500_000_000_000n,
          stableMemoryBytes: 65536n,
          memoryBytes: 1048576n,
          memoryLimitBytes: [3221225472n],
          lowMemory: [false],
        },
      };
    },
  };
  const out = await createClient({ actor }).resources();
  expect(called).toBe(1);
  expect(!hasBigInt(out)).toBeTruthy();
  expect(out).toStrictEqual({
    cycles: 1_500_000_000_000,
    stableMemoryBytes: 65536,
    memoryBytes: 1048576,
    memoryLimitBytes: 3221225472,
    lowMemory: false,
  });
  expect(Object.keys(out).sort()).toStrictEqual([
    "cycles",
    "lowMemory",
    "memoryBytes",
    "memoryLimitBytes",
    "stableMemoryBytes",
  ]);
});

test("resources returns null for empty memory opts", async () => {
  const actor = {
    resources: async () => ({
      ok: { cycles: 1n, stableMemoryBytes: 2n, memoryBytes: 3n, memoryLimitBytes: [], lowMemory: [] },
    }),
  };
  expect(await createClient({ actor }).resources()).toStrictEqual({
    cycles: 1,
    stableMemoryBytes: 2,
    memoryBytes: 3,
    memoryLimitBytes: null,
    lowMemory: null,
  });
});

test("resources rejects with the trap text", async () => {
  const actor = {
    resources: async () => {
      throw new Error("Call failed:\n  Reject text: Canister trapped: " + trapText("notAnOwner") + "\n");
    },
  };
  await expect(createClient({ actor }).resources()).rejects.toSatisfy((e) => {
    expect(e instanceof Error).toBeTruthy();
    expect(e.message).toBe(trapText("notAnOwner"));
    return true;
  });
});

test("idlFactory has a resources query method with no arguments", () => {
  const resources = idlFactory({ IDL })._fields.find(([name]) => name === "resources")?.[1];
  expect(resources).toBeTruthy();
  expect(resources.annotations).toStrictEqual(["query"]);
  expect(resources.argTypes.length).toBe(0);
});

test("the five methods that return a Result reject with the err text", async () => {
  const err = (title) => async () => ({ err: trapText(title) });
  const c = createClient({
    actor: {
      add_viewer: err("invalidViewer"),
      remove_viewer: err("notAnOwner"),
      list_viewers: err("notAnOwner"),
      set_path_patterns: err("tooManyPathPatterns"),
      resources: err("notAnOwner"),
    },
  });
  const rejectsWith = (p, title) =>
    expect(p).rejects.toSatisfy((e) => e instanceof Error && e.message === trapText(title));
  await rejectsWith(c.addViewer("s", P1), "invalidViewer");
  await rejectsWith(c.removeViewer("s", P1), "notAnOwner");
  await rejectsWith(c.listViewers("s"), "notAnOwner");
  await rejectsWith(c.setPathPatterns("s", ["/a/:id"]), "tooManyPathPatterns");
  await rejectsWith(c.resources(), "notAnOwner");
});

test("siteTimeZone converts BigInt fields, setAt nanoseconds to milliseconds, and since", async () => {
  const actor = {
    site_time_zone: async (...a) => {
      expect(a).toStrictEqual(["s"]);
      return {
        ok: {
          zone: "Europe/Zurich",
          offsets: [
            { from: 0n, minutes: 60n },
            { from: 1_700_000_000n, minutes: -120n },
          ],
          setAt: [1_700_000_000_123_456_789n],
          since: [20788n],
        },
      };
    },
  };
  const out = await createClient({ actor }).siteTimeZone("s");
  expect(!hasBigInt(out)).toBeTruthy();
  expect(out).toStrictEqual({
    zone: "Europe/Zurich",
    offsets: [
      { from: 0, minutes: 60 },
      { from: 1_700_000_000, minutes: -120 },
    ],
    setAt: 1_700_000_000_123,
    since: 20788,
  });
});

test("siteTimeZone returns setAt and since null when the opts are absent", async () => {
  const actor = {
    site_time_zone: async () => ({
      ok: { zone: "UTC", offsets: [{ from: 0n, minutes: 0n }], setAt: [], since: [] },
    }),
  };
  const out = await createClient({ actor }).siteTimeZone("s");
  expect(out.setAt).toBeNull();
  expect(out.since).toBeNull();
});

test("setSiteTimeZone sends BigInt offsets and resolves with nothing", async () => {
  let args;
  const actor = {
    set_site_time_zone: async (...a) => {
      args = a;
      return { ok: null };
    },
  };
  const out = await createClient({ actor }).setSiteTimeZone("s", "Europe/Zurich", [{ from: 0, minutes: -60 }]);
  expect(out).toBeUndefined();
  expect(args).toStrictEqual(["s", "Europe/Zurich", [{ from: 0n, minutes: -60n }]]);
});

test("siteTimeZone and setSiteTimeZone reject with the err text", async () => {
  const actor = {
    site_time_zone: async () => ({ err: trapText("notAuthorized") }),
    set_site_time_zone: async () => ({ err: trapText("invalidOffsets") }),
  };
  const c = createClient({ actor });
  await expect(c.siteTimeZone("s")).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === trapText("notAuthorized"),
  );
  await expect(c.setSiteTimeZone("s", "UTC", [])).rejects.toSatisfy(
    (e) => e instanceof Error && e.message === trapText("invalidOffsets"),
  );
});

test("sharedAgent gives one agent per identity and host", async () => {
  const host = "http://127.0.0.1:1";
  const alice = {} as Identity;
  const bob = {} as Identity;
  expect(sharedAgent(host)).toBe(sharedAgent(host));
  expect(sharedAgent(host, alice)).toBe(sharedAgent(host, alice));
  expect(sharedAgent(host, alice)).not.toBe(sharedAgent(host, bob));
  expect(sharedAgent(host, alice)).not.toBe(sharedAgent(host));
  expect(sharedAgent(host)).not.toBe(sharedAgent("http://127.0.0.1:2"));
  expect((await sharedAgent(host, alice)).config.identity).toBe(alice);
  expect((await sharedAgent(host)).config.identity).toBe(undefined);
});

test("the four filter methods send op as [] for a missing op and for is, and as a variant for the others", async () => {
  const sent: unknown[][] = [];
  const last = (a: unknown[]) => a.find((x) => Array.isArray(x) && x.length > 0 && typeof x[0] === "object");
  const record = async (...a: unknown[]) => {
    sent.push(last(a) as unknown[]);
    return { err: "x" };
  };
  const actor = { filtered_stats: record, conversions: record, funnel: record, event_props: record };
  const c = createClient({ actor });
  const filters = [
    { dimension: "path", keys: ["a"] },
    { dimension: "ref", keys: ["b"], op: "is" },
    { dimension: "event", keys: ["c"], op: "isNot" },
    { dimension: "goal", keys: ["d"], op: "contains" },
  ] as const;
  const expected = [
    { dimension: "path", keys: ["a"], op: [] },
    { dimension: "ref", keys: ["b"], op: [] },
    { dimension: "event", keys: ["c"], op: [{ isNot: null }] },
    { dimension: "goal", keys: ["d"], op: [{ contains: null }] },
  ];
  const fs = [...filters];
  await c.filteredStats("s", 1, 2, fs).catch(() => {});
  await c.conversions("s", 1, 2, fs).catch(() => {});
  await c.funnel("s", "n", 1, 2, fs).catch(() => {});
  await c.eventProps("s", 1, 2, "e", fs).catch(() => {});
  expect(sent).toStrictEqual([expected, expected, expected, expected]);
});

test("the invite methods map the roles and turn nanoseconds into milliseconds", async () => {
  const { Principal } = await import("@icp-sdk/core/principal");
  const calls = [];
  const actor = {
    has_owner: async () => false,
    claim_owner: async (code) => (calls.push(["claim", code]), { ok: null }),
    create_invite: async (role) => (
      calls.push(["create", role]), { ok: { id: 3n, secret: "ab".repeat(16), expiresAt: 1_700_000_000_123_000_000n } }
    ),
    list_invites: async () => ({
      ok: [
        {
          id: 1n,
          role: { owner: null },
          createdBy: Principal.fromText(P1),
          createdAt: 5_000_000n,
          expiresAt: 9_000_000n,
        },
        {
          id: 2n,
          role: { viewer: "shop" },
          createdBy: Principal.fromText(P2),
          createdAt: 6_000_000n,
          expiresAt: 9_000_000n,
        },
      ],
    }),
    revoke_invite: async (id) => (calls.push(["revoke", id]), { ok: null }),
    accept_invite: async (secret) => (calls.push(["accept", secret]), { ok: { role: { viewer: "shop" }, used: true } }),
  };
  const c = createClient({ actor });
  expect(await c.hasOwner()).toBe(false);
  await c.claimOwner("code");
  expect(await c.createInvite("owner")).toStrictEqual({ id: 3, secret: "ab".repeat(16), expiresAt: 1_700_000_000_123 });
  await c.createInvite({ viewer: "shop" });
  expect(await c.listInvites()).toStrictEqual([
    { id: 1, role: "owner", createdBy: P1, createdAt: 5, expiresAt: 9 },
    { id: 2, role: { viewer: "shop" }, createdBy: P2, createdAt: 6, expiresAt: 9 },
  ]);
  await c.revokeInvite(2);
  expect(await c.acceptInvite("s")).toStrictEqual({ role: { viewer: "shop" }, used: true });
  expect(calls).toStrictEqual([
    ["claim", "code"],
    ["create", { owner: null }],
    ["create", { viewer: "shop" }],
    ["revoke", 2n],
    ["accept", "s"],
  ]);
});

test("a refused claim and a dead invite reject with the text of the canister", async () => {
  const c = createClient({
    actor: {
      claim_owner: async () => ({ err: "invalid setup code" }),
      accept_invite: async () => ({ err: "invalid invite" }),
    },
  });
  await expect(c.claimOwner("x")).rejects.toThrow("invalid setup code");
  await expect(c.acceptInvite("x")).rejects.toThrow("invalid invite");
});

test("the stack that the SDK puts in a message is removed", async () => {
  const text = (message: string) =>
    createClient({ actor: { stats: () => Promise.reject(new Error(message)) } })
      .stats("s", 1, 2)
      .catch((e: Error) => e.message);
  expect(
    await text(
      "Failed to fetch HTTP request: TypeError: Failed to fetch\n    at fetch (https://a.example/x.js:1:2)\n    at go",
    ),
  ).toBe("Failed to fetch HTTP request: TypeError: Failed to fetch");
  expect(
    await text("Failed to fetch HTTP request: go@https://a.example/x.js:1:2\nasync*@https://a.example/x.js:3:4\n"),
  ).toBe("Failed to fetch HTTP request");
});
