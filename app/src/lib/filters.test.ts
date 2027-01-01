import { describe, expect, it } from "vitest";
import paramsFixture from "../../../shared/fixtures/filter-params.json";
import fixture from "./fixtures/filter-links.json";
import {
  FILTER_DAYS_NOTICE,
  filterLabel,
  filterParams,
  matchKeys,
  rawDaysNote,
  readFilters,
  removeFilter,
  setFilter,
  valuesOf,
  withFilters,
} from "./filters.ts";
import type { Filter } from "./shared.ts";

const f = (dimension: Filter["dimension"], ...keys: string[]): Filter => ({
  dimension,
  keys,
});

describe("filter links fixture", () => {
  for (const [i, c] of (fixture.canonical as { filters: Filter[]; search: string }[]).entries()) {
    it(`canonical ${i}`, () => {
      expect(filterParams(c.filters)).toBe(c.search);
      expect(readFilters(c.search)).toEqual(c.filters);
    });
  }
  for (const [i, c] of (fixture.read as { filters: Filter[]; search: string }[]).entries()) {
    it(`read ${i}`, () => {
      expect(readFilters(c.search)).toEqual(c.filters);
    });
  }
  it("covers all 14 dimensions", () => {
    const standard = (c: { filters: { dimension: string }[] }) =>
      c.filters.filter((x) => !x.dimension.startsWith("prop:")).length;
    expect(Math.max(...fixture.canonical.map(standard))).toBe(14);
  });
});

describe("filter params fixture", () => {
  for (const [i, c] of (paramsFixture as { search: string; filters: Filter[]; write: boolean }[]).entries()) {
    it(`entry ${i}: ${c.search}`, () => {
      if (c.write) expect(filterParams(c.filters)).toBe(c.search);
      expect(readFilters(c.search)).toEqual(c.filters);
    });
  }
});

describe("withFilters", () => {
  it("appends with ? or &", () => {
    expect(withFilters("/site/", [f("path", "/a")])).toBe("/site/?f.path=%2Fa");
    expect(withFilters("/site/?id=x", [f("path", "/a")])).toBe("/site/?id=x&f.path=%2Fa");
  });
  it("keeps the path for no filter", () => {
    expect(withFilters("/site/?id=x", [])).toBe("/site/?id=x");
  });
});

describe("setFilter", () => {
  it("replaces a dimension", () => {
    expect(setFilter([f("path", "/a")], f("path", "/b"))).toEqual([f("path", "/b")]);
  });
  it("adds in canonical order", () => {
    expect(setFilter([f("os", "Linux")], f("path", "/a"))).toEqual([f("path", "/a"), f("os", "Linux")]);
  });
  it("dedupes and caps keys at 64", () => {
    expect(setFilter([], f("path", "a", "a", "b"))).toEqual([f("path", "a", "b")]);
    const keys = Array.from({ length: 70 }, (_, i) => `k${i}`);
    expect(setFilter([], f("path", ...keys))[0].keys).toEqual(keys.slice(0, 64));
  });
  it("keeps op for isNot and contains and leaves it out for is", () => {
    expect(setFilter([], { dimension: "path", keys: ["/a"], op: "is" })).toEqual([{ dimension: "path", keys: ["/a"] }]);
    expect(setFilter([], { dimension: "path", keys: ["/a"], op: "isNot" })).toEqual([
      { dimension: "path", keys: ["/a"], op: "isNot" },
    ]);
    expect(setFilter([], { dimension: "path", keys: ["docs"], op: "contains" })).toEqual([
      { dimension: "path", keys: ["docs"], op: "contains" },
    ]);
    expect(setFilter([{ dimension: "path", keys: ["/a"], op: "isNot" }], f("path", "/b"))).toEqual([f("path", "/b")]);
  });
  it("places entryPage right after path", () => {
    expect(setFilter([f("referrer", "(none)"), f("path", "/a")], f("entryPage", "/"))).toEqual([
      f("path", "/a"),
      f("entryPage", "/"),
      f("referrer", "(none)"),
    ]);
  });
});

describe("property filters", () => {
  const plan = f("prop:plan", "pro");
  it("setFilter adds a second property filter in name order", () => {
    expect(setFilter([plan], f("prop:a", "x"))).toEqual([f("prop:a", "x"), plan]);
  });
  it("setFilter replaces the same name", () => {
    expect(setFilter([plan, f("prop:b", "1")], f("prop:plan", "team"))).toEqual([
      f("prop:b", "1"),
      f("prop:plan", "team"),
    ]);
  });
  it("setFilter keeps property filters when a standard filter changes", () => {
    expect(setFilter([f("os", "Linux"), plan], f("path", "/a"))).toEqual([f("path", "/a"), f("os", "Linux"), plan]);
    expect(setFilter([plan], f("path", "/a"))).toEqual([f("path", "/a"), plan]);
  });
  it("setFilter ignores an invalid name", () => {
    const before = [f("path", "/a"), plan];
    expect(setFilter(before, f("prop:a-b", "x"))).toEqual(before);
    expect(setFilter(before, f("prop:", "x"))).toEqual(before);
    expect(setFilter(before, f(`prop:${"a".repeat(33)}`, "x"))).toEqual(before);
  });
  it("removeFilter removes one property filter only", () => {
    expect(removeFilter([f("path", "/a"), f("prop:a", "x"), plan], "prop:plan")).toEqual([
      f("path", "/a"),
      f("prop:a", "x"),
    ]);
  });
  it("filterLabel shows the name and the value", () => {
    expect(filterLabel(plan)).toEqual({ dimension: "plan", op: "is", key: "pro" });
    expect(filterLabel(f("prop:plan", "a", "b", "c", "d", "e"))).toEqual({
      dimension: "plan",
      op: "is",
      key: "a, b, c and 2 more",
    });
  });
});

describe("removeFilter", () => {
  it("removes one dimension", () => {
    expect(removeFilter([f("path", "/a"), f("os", "Linux")], "path")).toEqual([f("os", "Linux")]);
  });
});

describe("filterLabel", () => {
  it("labels each dimension", () => {
    expect(filterLabel(f("path", "/a"))).toEqual({
      dimension: "Page",
      op: "is",
      key: "/a",
    });
    expect(filterLabel(f("entryPage", "/docs/"))).toEqual({
      dimension: "Entry page",
      op: "is",
      key: "/docs/",
    });
    expect(filterLabel(f("referrer", "news.example"))).toEqual({
      dimension: "Referrer",
      op: "is",
      key: "news.example",
    });
    expect(filterLabel(f("utmSource", "(none)"))).toEqual({
      dimension: "Source",
      op: "is",
      key: "No source",
    });
    expect(filterLabel(f("utmMedium", "(none)"))).toEqual({
      dimension: "Medium",
      op: "is",
      key: "No medium",
    });
    expect(filterLabel(f("utmCampaign", "(none)"))).toEqual({
      dimension: "Campaign",
      op: "is",
      key: "No campaign",
    });
    expect(filterLabel(f("ref", "(none)"))).toEqual({
      dimension: "Ref",
      op: "is",
      key: "No ref",
    });
    expect(filterLabel(f("device", "desktop"))).toEqual({
      dimension: "Screen",
      op: "is",
      key: "Desktop",
    });
    expect(filterLabel(f("browser", "Firefox"))).toEqual({
      dimension: "Browser",
      op: "is",
      key: "Firefox",
    });
    expect(filterLabel(f("os", "Linux"))).toEqual({
      dimension: "System",
      op: "is",
      key: "Linux",
    });
    expect(filterLabel(f("language", "de"))).toEqual({
      dimension: "Language",
      op: "is",
      key: "German",
    });
    expect(filterLabel(f("event", "signup"))).toEqual({
      dimension: "Event",
      op: "is",
      key: "signup",
    });
    expect(filterLabel(f("goal", "Signup"))).toEqual({
      dimension: "Goal",
      op: "is",
      key: "Signup",
    });
  });
  it("labels ops", () => {
    expect(filterLabel({ dimension: "path", keys: ["/docs/"], op: "isNot" })).toEqual({
      dimension: "Page",
      op: "is not",
      key: "/docs/",
    });
    expect(filterLabel({ dimension: "path", keys: ["docs"], op: "contains" })).toEqual({
      dimension: "Page",
      op: "contains",
      key: "docs",
    });
    expect(filterLabel({ dimension: "timeZone", keys: ["Europe/Berlin", "Europe/Busingen"], op: "isNot" })).toEqual({
      dimension: "Country",
      op: "is not",
      key: "Germany",
    });
  });
  it("labels time zones", () => {
    expect(filterLabel(f("timeZone", "Europe/Berlin", "Europe/Busingen"))).toEqual({
      dimension: "Country",
      op: "is",
      key: "Germany",
    });
    expect(filterLabel(f("timeZone", "Europe/Berlin", "Asia/Kolkata"))).toEqual({
      dimension: "Time zone",
      op: "is",
      key: "Europe/Berlin, Asia/Kolkata",
    });
  });
  it("labels countries", () => {
    expect(filterLabel(f("country", "FR"))).toEqual({ dimension: "Country", op: "is", key: "France" });
    expect(filterLabel(f("country", "ZZZZ"))).toEqual({ dimension: "Country", op: "is", key: "ZZZZ" });
    expect(filterLabel(f("country", "(none)"))).toEqual({ dimension: "Country", op: "is", key: "Unknown" });
  });
  it("shows (none) referrer as Direct", () => {
    expect(filterLabel(f("referrer", "(none)"))).toEqual({
      dimension: "Referrer",
      op: "is",
      key: "Direct",
    });
  });
  it("shortens long lists", () => {
    expect(filterLabel(f("path", "a", "b", "c", "d", "e"))).toEqual({
      dimension: "Page",
      op: "is",
      key: "a, b, c and 2 more",
    });
  });
});

const row = (key: string, visitors: number) => ({ key, views: visitors, sessions: visitors, visitors });
const stats = {
  paths: [row("/a", 1), row("/docs/", 5)],
  referrers: [row("(none)", 2), row("news.ycombinator.com", 4)],
  utmSources: [row("(none)", 1)],
  utmMediums: [],
  utmCampaigns: [],
  refs: [],
  devices: [row("desktop", 3)],
  browsers: [row("Firefox", 3)],
  oses: [row("Linux", 3)],
  languages: [row("fr", 2)],
  timeZones: [row("Europe/Berlin", 2), row("Etc/Nowhere", 9), row("Europe/Busingen", 1)],
  countries: [],
  events: [{ name: "signup", count: 3, visitors: 2 }],
  pages: [
    { key: "/", views: 10, sessions: 7, exits: 2, bounces: 1 },
    { key: "/docs/", views: 8, sessions: 3, exits: 1, bounces: 0 },
    { key: "/zero", views: 2, sessions: 0, exits: 0, bounces: 0 },
  ],
} as unknown as Parameters<typeof valuesOf>[0]["stats"];
const goals = { firstDay: 1, partial: false, visitors: 3, goals: [{ name: "buy", visitors: 2 }] } as never;
const props = {
  firstDay: 1,
  partial: false,
  props: [{ name: "plan", values: [{ value: "pro", count: 2, visitors: 1 }] }],
};
const src = { stats, goals, props };

describe("valuesOf", () => {
  it("lists the rows of a dimension, most visitors first", () => {
    expect(valuesOf(src, "path").map((v) => [v.id, v.visitors])).toEqual([
      ["/docs/", 5],
      ["/a", 1],
    ]);
    expect(valuesOf(src, "referrer").map((v) => v.label)).toEqual(["news.ycombinator.com", "Direct"]);
    expect(valuesOf(src, "utmSource")[0]).toMatchObject({ keys: ["(none)"], label: "No source" });
    expect(valuesOf(src, "device")[0]?.label).toBe("Desktop");
    expect(valuesOf(src, "language")[0]?.label).toBe("French");
    expect(valuesOf(src, "browser")[0]?.keys).toEqual(["Firefox"]);
    expect(valuesOf(src, "os")[0]?.keys).toEqual(["Linux"]);
  });
  it("takes events, goals and properties", () => {
    expect(valuesOf(src, "event")).toEqual([{ id: "signup", label: "signup", keys: ["signup"], visitors: 2 }]);
    expect(valuesOf(src, "goal")[0]).toMatchObject({ keys: ["buy"], visitors: 2 });
    expect(valuesOf(src, "prop:plan")[0]).toMatchObject({ keys: ["pro"], visitors: 1 });
    expect(valuesOf(src, "prop:other")).toEqual([]);
  });
  it("gives one row per country with its zones, and none without zones", () => {
    const rows = valuesOf(src, "timeZone");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.label).toBe("Germany");
    expect(rows[0]?.keys.sort()).toEqual(["Europe/Berlin", "Europe/Busingen"]);
    expect(rows[0]?.visitors).toBe(3);
  });
  it("gives one row per IP country", () => {
    const ip = { ...src, stats: { ...stats, countries: [row("FR", 4), row("(none)", 1)] } } as typeof src;
    expect(valuesOf(ip, "country").map((v) => [v.keys[0], v.label])).toEqual([
      ["FR", "France"],
      ["(none)", "Unknown"],
    ]);
  });
  it("gives entry page values from pages sessions", () => {
    expect(valuesOf(src, "entryPage")).toEqual([
      { id: "/", label: "/", keys: ["/"], visitors: 7 },
      { id: "/docs/", label: "/docs/", keys: ["/docs/"], visitors: 3 },
    ]);
  });
  it("gives nothing without data", () => {
    const none = { stats: null, goals: null, props: null };
    for (const d of ["path", "entryPage", "timeZone", "country", "event", "goal", "prop:plan"] as const) {
      expect(valuesOf(none, d)).toEqual([]);
    }
  });
});

describe("matchKeys", () => {
  const values = [
    { id: "/docs/a", label: "/docs/a", keys: ["/docs/a"], visitors: 3 },
    { id: "DE", label: "Germany", keys: ["Europe/Berlin", "Europe/Busingen"], visitors: 2 },
    { id: "/Docs/b", label: "/Docs/b", keys: ["/docs/a"], visitors: 1 },
  ];
  it("matches the label or the id, in any case", () => {
    expect(matchKeys(values, " DOCS ").values.map((v) => v.id)).toEqual(["/docs/a", "/Docs/b"]);
    expect(matchKeys(values, "germ").keys).toEqual(["Europe/Berlin", "Europe/Busingen"]);
    expect(matchKeys(values, "de").values.map((v) => v.id)).toContain("DE");
  });
  it("matches all for blank text and none for no match", () => {
    expect(matchKeys(values, "  ").values).toHaveLength(3);
    expect(matchKeys(values, "zzz")).toEqual({ values: [], keys: [] });
  });
  it("lists a key once", () => {
    expect(matchKeys(values, "docs").keys).toEqual(["/docs/a"]);
  });
});

describe("the note of a list that reads the raw hits", () => {
  const day = (n: number, views = 1) => ({ day: n, views, visitors: views, sessions: views, bounces: 0 });
  const note = (days: ReturnType<typeof day>[], firstDay: number | null, filters: Filter[] = [], from = 72) =>
    rawDaysNote("Goals", { filters, from, range: "30d", filterInfo: null, stats: { days } }, firstDay, 100);

  it("with no filter, a young site has no note", () => {
    expect(note([day(99, 0), day(100), day(101)], 100)).toBe("");
  });

  it("with no filter, a day before the first raw day gives the start and the limit", () => {
    expect(note([day(99), day(100)], 100)).toBe("From 1970-04-11. Goals count the last 90 days.");
    expect(note([day(99)], null)).toBe("Goals count the last 90 days.");
  });

  it("with a filter, the note says how to see the older days", () => {
    expect(note([], 100, [f("path", "/")])).toBe(`From 1970-04-11. ${FILTER_DAYS_NOTICE}`);
    expect(note([], 100, [f("path", "/")], 100)).toBe("");
  });
});
