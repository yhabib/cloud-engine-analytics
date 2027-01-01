import { expect, test } from "vitest";
import { buildCommands, isPaletteKey, matchCommands, type PaletteContext } from "./palette.ts";

const base: PaletteContext = {
  page: "site",
  site: "landing",
  sites: [{ site: "landing", host: "landing.app" }, { site: "docs" }],
  range: "30d",
  comparing: true,
  panels: ["Sources", "Pages"],
  owner: true,
  signedIn: true,
  docs: "https://example.org/docs",
};
const ids = (ctx: PaletteContext) => buildCommands(ctx).map((c) => c.id);
const labels = (ctx: PaletteContext, query: string) => matchCommands(buildCommands(ctx), query).map((c) => c.label);

test("the site page has sites, periods, metrics, panels, settings and app commands", () => {
  const all = buildCommands(base);
  expect([...new Set(all.map((c) => c.group))]).toEqual([
    "Sites",
    "Period",
    "Metric",
    "On this page",
    "Settings",
    "App",
  ]);
  expect(all.find((c) => c.id === "site:landing")).toMatchObject({
    href: "/site/?id=landing",
    current: true,
    hint: "landing.app",
  });
  expect(all.find((c) => c.id === "range:30d")).toMatchObject({ label: "30 days", keys: "T", current: true });
  expect(all.find((c) => c.id === "range:7d")?.current).toBe(false);
  expect(all.find((c) => c.id === "metric:bounce-rate")).toMatchObject({ label: "Bounce rate", keys: "5" });
  expect(all.find((c) => c.id === "panel:1")?.label).toBe("Pages");
  expect(all.find((c) => c.id === "settings:goals-section")?.href).toBe("/settings/#goals-section");
  expect(all.find((c) => c.id === "compare")?.label).toBe("Stop the comparison");
});

test("the sites page and the settings page have no period and no metric", () => {
  for (const page of ["sites", "settings"] as const) {
    const list = ids({ ...base, page, site: null, panels: [] });
    expect(list.some((id) => /^(range|metric):|^(custom|compare|filter|help)$/.test(id))).toBe(false);
    expect(list).toContain("site:docs");
    expect(list).toContain("settings:access-section");
  }
});

test("on the settings page a section is not a link", () => {
  const all = buildCommands({ ...base, page: "settings", site: null });
  expect(all.find((c) => c.id === "settings:sites-section")?.href).toBeUndefined();
});

test("the canister parameter stays in each link", () => {
  const all = buildCommands({ ...base, canister: "abc" });
  expect(all.find((c) => c.id === "site:docs")?.href).toBe("/site/?id=docs&canister=abc");
  expect(all.find((c) => c.id === "settings:sites-section")?.href).toBe("/settings/?canister=abc#sites-section");
  expect(all.find((c) => c.id === "nav:add-site")?.href).toBe("/settings/?canister=abc#add-site");
});

test("only an owner gets Add a site, and the sign command follows the session", () => {
  expect(ids({ ...base, owner: false })).not.toContain("nav:add-site");
  expect(ids(base)).toContain("sign-out");
  expect(ids({ ...base, signedIn: false })).toContain("sign-in");
  expect(ids({ ...base, signedIn: false })).not.toContain("sign-out");
});

test("an empty query keeps each command in order", () => {
  const all = buildCommands(base);
  expect(matchCommands(all, "  ")).toEqual(all);
});

test("a label that starts with the query comes first", () => {
  expect(labels(base, "so")).toEqual(["Sources", "Stop the comparison"]);
  expect(labels(base, "last 7")).toEqual(["7 days"]);
  expect(labels(base, "month to date")).toEqual(["This month"]);
  expect(labels(base, "DOCS")[0]).toBe("docs");
});

test("the query matches the group, the hint and words in any order", () => {
  expect(labels(base, "landing.app")).toEqual(["landing"]);
  expect(labels(base, "settings goals")).toEqual(["Goals"]);
  expect(labels(base, "days 30")).toEqual(["30 days"]);
  expect(labels(base, "zzz")).toEqual([]);
});

test("the palette key is K with Ctrl or Cmd only", () => {
  expect(isPaletteKey({ key: "k", metaKey: true })).toBe(true);
  expect(isPaletteKey({ key: "K", ctrlKey: true })).toBe(true);
  expect(isPaletteKey({ key: "k" })).toBe(false);
  expect(isPaletteKey({ key: "k", ctrlKey: true, shiftKey: true })).toBe(false);
  expect(isPaletteKey({ key: "j", ctrlKey: true })).toBe(false);
});

test("a viewer gets no settings commands", () => {
  const all = buildCommands({ ...base, owner: false, viewer: true });
  expect(all.filter((c) => c.group === "Settings")).toEqual([]);
});
