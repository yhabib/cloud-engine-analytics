import assert from "node:assert/strict";
import { test } from "node:test";
import type { SiteStats } from "../site/types.ts";
import { matchCommands, type PaletteContext, paletteCommands } from "./palette.ts";

const row = (key: string) => ({ key, views: 1, sessions: 1, exits: 0, visitors: 1 });
const stats = {
  paths: Array.from({ length: 8 }, (_, i) => row(`/p${i}`)),
  referrers: [row("news.example")],
  browsers: [],
  oses: [],
  devices: [],
} as unknown as SiteStats;
const view = (over: Partial<NonNullable<PaletteContext["view"]>> = {}) => ({
  range: "30d",
  metric: "visitors",
  compared: false,
  filters: [],
  stats,
  ...over,
});
const sites = [{ site: "landing", host: "landing.example" }, { site: "docs" }];
const groups = (all: { group: string }[]) => [...new Set(all.map((c) => c.group))];

test("palette: groups in order on both pages", () => {
  assert.deepEqual(groups(paletteCommands({ sites, view: view() })), [
    "Period",
    "Metric",
    "Compare with",
    "Filter",
    "Sites",
    "View",
  ]);
  assert.deepEqual(groups(paletteCommands({ sites })), ["Sites", "View"]);
});

test("palette: realtime leaves out Compare and Filter", () => {
  const g = groups(
    paletteCommands({ sites, view: view({ range: "realtime", filters: [{ dimension: "path", keys: ["/"] }] }) }),
  );
  assert.deepEqual(g, ["Period", "Metric", "Sites", "View"]);
});

test("palette: filter labels and the 6 row cap", () => {
  const all = paletteCommands({ sites, view: view() }).filter((c) => c.group === "Filter");
  assert.equal(all.filter((c) => c.label.startsWith("Page is")).length, 6);
  assert.ok(all.some((c) => c.label === "Page is /p0"));
});

test("palette: an empty query hides filter values and keeps Clear", () => {
  const all = paletteCommands({ sites, view: view({ filters: [{ dimension: "path", keys: ["/"] }] }) });
  const shown = matchCommands(all, "  ");
  assert.deepEqual(
    shown.filter((c) => c.group === "Filter").map((c) => c.label),
    ["Clear the filters"],
  );
});

test("palette: every word matches, case-insensitive; no match gives []", () => {
  const all = paletteCommands({ sites, view: view() });
  assert.deepEqual(
    matchCommands(all, "LAST 7").map((c) => c.label),
    ["Last 7 days"],
  );
  assert.deepEqual(
    matchCommands(all, "landing.example").map((c) => c.label),
    ["landing"],
  );
  assert.deepEqual(matchCommands(all, "zzzz"), []);
});
