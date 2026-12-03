import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  RANGES,
  DEFAULT_RANGE,
  todayDay,
  rangeDays,
  buckets,
  priorDays,
  priorSeries,
  parseParams,
  toSearch,
  formatNumber,
} from "./range.js";

const day = (iso) => Date.parse(iso) / 86400000;
const CANISTER = "rrkah-fqaaa-aaaaa-aaaaq-cai";

test("constants", () => {
  assert.deepEqual(RANGES.map((r) => r.id), ["7d", "30d", "12m"]);
  assert.deepEqual(RANGES.map((r) => r.label), ["7 days", "30 days", "12 months"]);
  assert.deepEqual(RANGES.map((r) => r.phrase), ["last 7 days", "last 30 days", "last 12 months"]);
  assert.deepEqual(RANGES.map((r) => r.key), ["1", "2", "3"]);
  assert.equal(DEFAULT_RANGE, "30d");
});

test("todayDay at a UTC midnight boundary", () => {
  const midnight = Date.UTC(2026, 2, 4);
  assert.equal(todayDay(midnight - 1), midnight / 86400000 - 1);
  assert.equal(todayDay(midnight), midnight / 86400000);
  assert.equal(todayDay(midnight + 86400000 - 1), midnight / 86400000);
  assert.equal(typeof todayDay(), "number");
});

test("rangeDays for each range", () => {
  assert.deepEqual(rangeDays("7d", 100), { from: 94, to: 100 });
  assert.deepEqual(rangeDays("30d", 100), { from: 71, to: 100 });
  assert.deepEqual(rangeDays("12m", 1000), { from: 636, to: 1000 });
});

test("buckets zero-fill gaps and keep order", () => {
  const today = day("2026-03-10");
  const { from, to } = rangeDays("7d", today);
  const b = buckets(
    [
      { day: today, views: 5, sessions: 3, visitors: 2, bounces: 2 },
      { day: today - 4, views: 1, sessions: 1, visitors: 1, bounces: 1 },
      { day: from - 1, views: 99, sessions: 99, visitors: 99, bounces: 99 },
    ],
    "7d",
    from,
    to,
  );
  assert.equal(b.length, 7);
  assert.deepEqual(
    b.map((x) => x.start),
    [0, 1, 2, 3, 4, 5, 6].map((i) => from + i),
  );
  assert.equal(b[0].label, "Mar 4");
  assert.deepEqual(b[6], { label: "Mar 10", start: today, views: 5, sessions: 3, visitors: 2, bounces: 2 });
  assert.equal(b[2].views, 1);
  assert.equal(b[1].views, 0);
  assert.deepEqual(b.map((x) => x.bounces), [0, 0, 1, 0, 0, 0, 2]);
  assert.equal(buckets([], "30d", 0, 29).length, 30);
});

test("buckets sums a month for 12m, partial edges", () => {
  const to = day("2026-03-15");
  const { from } = rangeDays("12m", to);
  const rows = [
    { day: day("2026-03-01"), views: 1, sessions: 1, visitors: 1, bounces: 1 },
    { day: day("2026-03-15"), views: 2, sessions: 2, visitors: 1, bounces: 2 },
    { day: day("2026-03-16"), views: 50, sessions: 50, visitors: 50, bounces: 50 },
    { day: day("2026-01-10"), views: 4, sessions: 3, visitors: 2, bounces: 1 },
    { day: day("2026-01-20"), views: 6, sessions: 4, visitors: 3 },
  ];
  const b = buckets(rows, "12m", from, to);
  assert.ok(b.length === 12 || b.length === 13);
  assert.equal(b.at(-1).label, "Mar 2026");
  assert.equal(b.at(-1).start, day("2026-03-01"));
  assert.equal(b.at(-1).views, 3);
  assert.equal(b.at(-1).bounces, 3);
  const jan = b.find((x) => x.label === "Jan 2026");
  assert.deepEqual([jan.views, jan.sessions, jan.visitors, jan.bounces], [10, 7, 5, 1]);
  assert.equal(b.find((x) => x.label === "Feb 2026").views, 0);
});

test("buckets spans a year change", () => {
  const to = day("2026-02-10");
  const { from } = rangeDays("12m", to);
  const b = buckets([{ day: day("2025-12-31"), views: 7, sessions: 1, visitors: 1 }], "12m", from, to);
  const labels = b.map((x) => x.label);
  const i = labels.indexOf("Dec 2025");
  assert.deepEqual(labels.slice(i, i + 3), ["Dec 2025", "Jan 2026", "Feb 2026"]);
  assert.equal(b[i].views, 7);
  assert.ok(b.every((x, k) => k === 0 || x.start > b[k - 1].start));
  const d = buckets([], "7d", day("2025-12-29"), day("2026-01-04"));
  assert.deepEqual([d[2].label, d[3].label], ["Dec 31", "Jan 1"]);
});

test("parseParams", () => {
  assert.deepEqual(parseParams(`?canister=${CANISTER}&site=my-site&range=7d`), {
    canister: CANISTER,
    site: "my-site",
    range: "7d",
    metric: "visitors",
  });
  assert.deepEqual(parseParams(`canister=${CANISTER}&site=a&range=12m`), {
    canister: CANISTER,
    site: "a",
    range: "12m",
    metric: "visitors",
  });
  assert.equal(parseParams("?canister=NOT_VALID").canister, null);
  assert.deepEqual(parseParams(""), { canister: null, site: null, range: "30d", metric: "visitors" });
  assert.equal(parseParams("?site=Bad_Site!").site, null);
  assert.equal(parseParams(`?site=${"a".repeat(65)}`).site, null);
  assert.equal(parseParams("?range=1y").range, DEFAULT_RANGE);
});

test("toSearch round-trips", () => {
  const v = { canister: CANISTER, site: "my-site", range: "12m", metric: "views" };
  const s = toSearch(v);
  assert.ok(s.startsWith("?"));
  assert.deepEqual(parseParams(s), v);
  const partial = toSearch({ canister: null, site: "x", range: "7d" });
  assert.ok(!partial.includes("canister"));
  assert.deepEqual(parseParams(partial), { canister: null, site: "x", range: "7d", metric: "visitors" });
});

test("formatNumber", () => {
  assert.equal(formatNumber(12345), "12,345");
  assert.equal(formatNumber(0), "0");
});

test("params contract fixture", () => {
  const entries = JSON.parse(readFileSync(new URL("./fixtures/params.json", import.meta.url), "utf8"));
  assert.ok(entries.length >= 6);
  for (const e of entries) {
    assert.deepEqual(parseParams(e.search), e.params, e.search);
    if (!e.parseOnly) assert.equal(toSearch(e.params), e.search);
  }
});

test("RANGES carry the before phrase", () => {
  assert.deepEqual(RANGES.map((r) => r.before), ["the 7 days before", "the 30 days before", "the 12 months before"]);
});

test("priorDays is the period just before the range", () => {
  assert.deepEqual(priorDays("7d", 20000), { from: 19987, to: 19993 });
  assert.deepEqual(priorDays("30d", 20000), { from: 19941, to: 19970 });
  assert.deepEqual(priorDays("12m", 20000), { from: 19271, to: 19635 });
  assert.deepEqual(priorDays("nope", 20000), priorDays("30d", 20000));
});

test("priorSeries is null without a prior", () => {
  assert.equal(priorSeries([{}], null, "7d"), null);
  assert.equal(priorSeries([{}], undefined, "7d"), null);
});

test("priorSeries pairs days one to one", () => {
  for (const id of ["7d", "30d"]) {
    const cur = rangeDays(id, 20000);
    const p = priorDays(id, 20000);
    const series = buckets([], id, cur.from, cur.to);
    const prior = { from: p.from, to: p.to, days: [{ day: p.from, views: 3, sessions: 2, visitors: 1 }, { day: p.to, views: 5, sessions: 4, visitors: 2 }] };
    const out = priorSeries(series, prior, id);
    assert.equal(out.length, series.length);
    assert.equal(out[0].views, 3);
    assert.equal(out.at(-1).views, 5);
  }
});

test("priorSeries aligns 12m months at the end and fills null", () => {
  const series = [{}, {}, {}, {}];
  const prior = { from: day("2024-02-10"), to: day("2024-03-20"), days: [{ day: day("2024-03-05"), views: 7, sessions: 1, visitors: 1 }] };
  const out = priorSeries(series, prior, "12m");
  assert.equal(out.length, 4);
  assert.equal(out[0], null);
  assert.equal(out[1], null);
  assert.equal(out[2].views, 0);
  assert.equal(out[3].views, 7);
});
