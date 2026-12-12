import { describe, expect, it, vi } from "vitest";
import { filterRowsOf, matchCommands, type PaletteInput, paletteCommands } from "./palette.ts";
import { METRICS, RANGES } from "./shared.ts";

const actions = () => ({
  selectSite: vi.fn(),
  allSites: vi.fn(),
  selectRange: vi.fn(),
  selectMetric: vi.fn(),
  setCompare: vi.fn(),
  setFilter: vi.fn(),
  clearFilters: vi.fn(),
  toggleTheme: vi.fn(),
});

const input = (over: Partial<PaletteInput> = {}): PaletteInput => ({
  site: "blog",
  sites: ["blog", "docs"],
  range: "7d",
  metric: "views",
  compare: false,
  filters: [],
  rows: [
    { dimension: "path", keys: ["/pricing", "/"] },
    { dimension: "country", keys: ["CH"] },
  ],
  actions: actions(),
  ...over,
});

const find = (cs: ReturnType<typeof paletteCommands>, id: string) => {
  const c = cs.find((x) => x.id === id);
  if (!c) throw new Error(`missing ${id}`);
  return c;
};

describe("paletteCommands", () => {
  it("orders the groups", () => {
    const groups = [
      ...new Set(paletteCommands(input({ filters: [{ dimension: "path", keys: ["/"] }] })).map((c) => c.group)),
    ];
    expect(groups).toEqual(["Period", "Metric", "Compare with", "Filter", "Sites", "View"]);
  });

  it("has unique ids", () => {
    const ids = paletteCommands(input()).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists periods and metrics", () => {
    const cs = paletteCommands(input());
    expect(cs.filter((c) => c.group === "Period")).toHaveLength(RANGES.length);
    expect(cs.filter((c) => c.group === "Metric")).toHaveLength(METRICS.length);
    expect(find(cs, "metric:views").label).toBe("Page views");
    expect(find(cs, "range:7d").key).toBe("W");
  });

  it("marks the current range and metric", () => {
    const cs = paletteCommands(input());
    expect(find(cs, "range:7d").hint).toBe("Current");
    expect(find(cs, "range:30d").hint).toBeUndefined();
    expect(find(cs, "metric:views").hint).toBe("Current");
    expect(find(cs, "metric:visitors").hint).toBeUndefined();
  });

  it("has only sites and view on the sites page", () => {
    const cs = paletteCommands(input({ site: null, compare: null }));
    expect(cs.map((c) => c.group)).toEqual(["Sites", "Sites", "Sites", "View"]);
    expect(cs.map((c) => c.id)).toEqual(["site:blog", "site:docs", "sites:all", "view:theme"]);
  });

  it("skips the current site", () => {
    const ids = paletteCommands(input()).map((c) => c.id);
    expect(ids).not.toContain("site:blog");
    expect(ids).toContain("site:docs");
  });

  it("skips compare when null or without setCompare", () => {
    expect(paletteCommands(input({ compare: null })).some((c) => c.group === "Compare with")).toBe(false);
    const a = actions();
    const { setCompare: _, ...rest } = a;
    expect(paletteCommands(input({ actions: rest })).some((c) => c.group === "Compare with")).toBe(false);
  });

  it("labels filters", () => {
    const cs = paletteCommands(input());
    expect(find(cs, "filter:path:/pricing").label).toBe("Page is /pricing");
    expect(find(cs, "filter:country:CH").label).toMatch(/^Country is (?!CH$)/);
  });

  it("adds Clear the filters only with filters", () => {
    expect(paletteCommands(input()).some((c) => c.label === "Clear the filters")).toBe(false);
    const cs = paletteCommands(input({ filters: [{ dimension: "path", keys: ["/"] }] }));
    expect(find(cs, "filter:clear").always).toBe(true);
  });

  it("runs the right action with the right argument", () => {
    const a = actions();
    const cs = paletteCommands(input({ actions: a, filters: [{ dimension: "path", keys: ["/"] }] }));
    find(cs, "range:30d").run();
    expect(a.selectRange).toHaveBeenCalledWith("30d");
    find(cs, "metric:visitors").run();
    expect(a.selectMetric).toHaveBeenCalledWith("visitors");
    find(cs, "compare:previous").run();
    expect(a.setCompare).toHaveBeenLastCalledWith(true);
    find(cs, "compare:off").run();
    expect(a.setCompare).toHaveBeenLastCalledWith(false);
    find(cs, "filter:path:/pricing").run();
    expect(a.setFilter).toHaveBeenCalledWith({ dimension: "path", keys: ["/pricing"] });
    find(cs, "filter:clear").run();
    expect(a.clearFilters).toHaveBeenCalledOnce();
    find(cs, "site:docs").run();
    expect(a.selectSite).toHaveBeenCalledWith("docs");
    find(cs, "sites:all").run();
    expect(a.allSites).toHaveBeenCalledOnce();
    find(cs, "view:theme").run();
    expect(a.toggleTheme).toHaveBeenCalledOnce();
  });
});

describe("filterRowsOf", () => {
  const row = (key: string) => ({ key, views: 1, sessions: 1, visitors: 1 });
  it("returns [] for null", () => expect(filterRowsOf(null)).toEqual([]));
  it("limits and skips empty lists", () => {
    const stats = {
      paths: Array.from({ length: 10 }, (_, i) => row(`/p${i}`)),
      referrers: [],
      countries: [row("CH"), row("DE")],
      browsers: [row("Firefox")],
    };
    const rows = filterRowsOf(stats);
    expect(rows.map((r) => r.dimension)).toEqual(["path", "country", "browser"]);
    expect(rows[0]?.keys).toHaveLength(6);
    expect(filterRowsOf(stats, 2)[0]?.keys).toEqual(["/p0", "/p1"]);
  });
});

describe("matchCommands", () => {
  const cs = paletteCommands(input({ filters: [{ dimension: "path", keys: ["/"] }] }));
  it("hides Filter commands without always on an empty query", () => {
    const m = matchCommands(cs, "  ");
    expect(m.some((c) => c.id === "filter:path:/pricing")).toBe(false);
    expect(m.some((c) => c.id === "filter:clear")).toBe(true);
    expect(m).toHaveLength(cs.length - 3);
  });
  it("matches every word, ignoring case", () => {
    expect(matchCommands(cs, "PAGE pricing").map((c) => c.id)).toEqual(["filter:path:/pricing"]);
    expect(matchCommands(cs, "last 7").map((c) => c.id)).toContain("range:7d");
  });
  it("matches the group and the hint", () => {
    expect(matchCommands(cs, "current").map((c) => c.id)).toEqual(["range:7d", "metric:views"]);
    expect(matchCommands(cs, "metric").every((c) => c.group === "Metric")).toBe(true);
  });
  it("keeps the input order", () => {
    const ids = matchCommands(cs, "last").map((c) => c.id);
    expect(ids).toEqual(cs.filter((c) => ids.includes(c.id)).map((c) => c.id));
  });
  it("returns nothing without a match", () => expect(matchCommands(cs, "zzzz")).toEqual([]));
});
