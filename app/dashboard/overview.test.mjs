import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SORTS,
  DEFAULT_SORT,
  overviewRange,
  summarize,
  changePercent,
  formatChange,
  changeDirection,
  formatCompact,
  formatRatio,
  visitorsLabel,
  filterSites,
  sortSites,
  isTrackerSilent,
} from "./overview.js";

const T = 500000;
const row = (hour, visitors, sessions = visitors, views = visitors, bounces = 0) => ({
  hour,
  visitors,
  sessions,
  views,
  bounces,
});

test("constants", () => {
  assert.equal(DEFAULT_SORT, "visitors");
  assert.deepEqual(
    SORTS.map((s) => s.label),
    ["Most visitors", "Name"],
  );
});

test("overviewRange", () => {
  const now = 123 * 3600000 + 1234;
  assert.deepEqual(overviewRange(now), { fromHour: 76, toHour: 123 });
});

test("summarize series and windows", () => {
  const { sites } = summarize(
    [
      {
        site: "a",
        hours: [
          row(T - 23, 1),
          row(T, 4),
          row(T - 5, 2),
          row(T - 24, 7),
          row(T - 47, 3),
          row(T - 48, 99),
          row(T + 1, 99),
        ],
      },
    ],
    T,
  );
  const s = sites[0];
  assert.equal(s.series.length, 24);
  assert.equal(s.series[0], 1);
  assert.equal(s.series[23], 4);
  assert.equal(s.series[18], 2);
  assert.equal(s.series[1], 0);
  assert.equal(s.visitors, 7);
  assert.equal(s.previousVisitors, 10);
  assert.equal(s.change, -30);
});

test("summarize empty site and all", () => {
  const { sites, all } = summarize(
    [
      { site: "a", hours: [] },
      { site: "b", hours: [row(T, 2, 1, 5), row(T - 30, 1, 1, 1)] },
      { site: "c", hours: [row(T, 1, 1, 1)] },
    ],
    T,
  );
  assert.deepEqual(sites[0].series, new Array(24).fill(0));
  assert.equal(sites[0].visitors, 0);
  assert.equal(sites[0].change, 0);
  assert.equal(all.visitors.value, 3);
  assert.equal(all.visitors.previous, 1);
  assert.equal(all.sessions.value, 2);
  assert.equal(all.views.value, 6);
  assert.equal(all.viewsPerSession.value, 3);
  assert.equal(all.viewsPerSession.previous, 1);
  assert.equal(all.viewsPerSession.change, 200);
  assert.equal(all.series[23], 3);
  const none = summarize([{ site: "a", hours: [] }], T).all;
  assert.equal(none.viewsPerSession.value, 0);
  assert.equal(none.viewsPerSession.change, 0);
});

test("summarize marks sites and metrics with no previous data as new", () => {
  const { sites, all } = summarize(
    [
      { site: "a", hours: [row(T, 2, 1, 5)] },
      { site: "b", hours: [] },
    ],
    T,
  );
  assert.equal(sites[0].change, null);
  assert.equal(sites[1].change, 0);
  assert.equal(all.visitors.change, null);
  assert.equal(all.sessions.change, null);
  assert.equal(all.views.change, null);
  assert.equal(all.viewsPerSession.change, null);
});

test("change", () => {
  assert.equal(changePercent(0, 5), null);
  assert.equal(changeDirection(null), "new");
  assert.equal(changeDirection(100), "up");
  assert.equal(changePercent(5, 0), -100);
  assert.equal(changeDirection(-100), "down");
  assert.equal(changePercent(0, 0), 0);
  assert.equal(changeDirection(0), "flat");
  assert.equal(changePercent(200, 250), 25);
  assert.equal(changePercent(3, 2), -33);
  assert.equal(formatChange(-33), "33%");
  assert.equal(formatChange(25), "25%");
});

test("compact numbers", () => {
  const cases = [
    [0, "0"],
    [7, "7"],
    [999, "999"],
    [1000, "1k"],
    [1400, "1.4k"],
    [12345, "12.3k"],
    [999999, "1M"],
    [1500000, "1.5M"],
  ];
  for (const [n, s] of cases) assert.equal(formatCompact(n), s);
  assert.equal(formatRatio(1.8), "1.8");
  assert.equal(formatRatio(0), "0.0");
});

test("visitorsLabel", () => {
  assert.equal(visitorsLabel(1), "visitor in last 24h");
  assert.equal(visitorsLabel(0), "visitors in last 24h");
  assert.equal(visitorsLabel(2), "visitors in last 24h");
});

const mk = (site, visitors) => ({ site, visitors, series: [], previousVisitors: 0, change: 0 });

test("filterSites", () => {
  const l = [mk("my-blog", 1), mk("shop", 2), mk("Blog-two", 3)];
  assert.deepEqual(
    filterSites(l, "log").map((s) => s.site),
    ["my-blog", "Blog-two"],
  );
  assert.deepEqual(
    filterSites(l, "SHOP").map((s) => s.site),
    ["shop"],
  );
  assert.deepEqual(
    filterSites(l, "  shop  ").map((s) => s.site),
    ["shop"],
  );
  assert.equal(filterSites(l, "").length, 3);
  assert.equal(filterSites(l, "   ").length, 3);
  assert.deepEqual(filterSites(l, "zzz"), []);
});

test("sortSites", () => {
  const l = [mk("b", 5), mk("c", 9), mk("a", 5)];
  const copy = [...l];
  assert.deepEqual(
    sortSites(l, "visitors").map((s) => s.site),
    ["c", "a", "b"],
  );
  assert.deepEqual(
    sortSites(l, "name").map((s) => s.site),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    sortSites(l, "bogus").map((s) => s.site),
    ["c", "a", "b"],
  );
  assert.deepEqual(l, copy);
});

test("isTrackerSilent truth table", () => {
  assert.equal(isTrackerSilent(0, 0), false);
  assert.equal(isTrackerSilent(5, 0), true);
  assert.equal(isTrackerSilent(5, 3), false);
  assert.equal(isTrackerSilent(0, 3), false);
});

test("summarize flags a site silent when views stop", () => {
  const { sites } = summarize(
    [
      { site: "gone", hours: [row(T - 30, 2, 2, 4), row(T - 24, 1, 1, 3)] },
      { site: "live", hours: [row(T - 30, 2, 2, 4), row(T - 1, 1, 1, 1)] },
      { site: "empty", hours: [] },
      { site: "old", hours: [row(T - 24 - 24, 9, 9, 9)] },
    ],
    T,
  );
  const by = Object.fromEntries(sites.map((s) => [s.site, s]));
  assert.equal(by.gone.silent, true);
  assert.equal(by.gone.views, 0);
  assert.equal(by.gone.previousViews, 7);
  assert.equal(by.live.silent, false);
  assert.equal(by.live.views, 1);
  assert.equal(by.empty.silent, false);
  assert.equal(by.old.previousViews, 0);
  assert.equal(by.old.silent, false);
});
