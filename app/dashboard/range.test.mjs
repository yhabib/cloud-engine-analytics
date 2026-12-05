import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  RANGES,
  DEFAULT_RANGE,
  todayDay,
  rangeDays,
  seriesKind,
  hourBuckets,
  minuteBuckets,
  buckets,
  parseParams,
  formatNumber,
  isoOfDay,
  dayOfIso,
  CUSTOM_RANGE,
  HOURLY_DAYS,
  MAX_CUSTOM_DAYS,
} from "./range.js";

const day = (iso) => Date.parse(iso) / 86400000;
const CANISTER = "rrkah-fqaaa-aaaaa-aaaaq-cai";

test("constants", () => {
  assert.deepEqual(
    RANGES.map((r) => r.id),
    ["realtime", "today", "yesterday", "7d", "30d", "mtd", "12m"],
  );
  assert.deepEqual(
    RANGES.map((r) => r.key),
    ["R", "D", "E", "W", "T", "M", "L"],
  );
  assert.deepEqual(
    RANGES.map((r) => r.group),
    [1, 1, 1, 2, 2, 3, 3],
  );
  assert.deepEqual(
    RANGES.map((r) => r.label),
    ["Realtime", "Today", "Yesterday", "Last 7 days", "Last 30 days", "Month to date", "Last 12 months"],
  );
  assert.deepEqual(
    RANGES.map((r) => r.phrase),
    ["so far today", "today", "yesterday", "last 7 days", "last 30 days", "this month", "last 12 months"],
  );
  assert.equal(DEFAULT_RANGE, "30d");
});

test("parseParams reads every range id", () => {
  for (const r of RANGES) assert.equal(parseParams(`?range=${r.id}`).range, r.id);
  assert.equal(parseParams("?range=nope").range, "30d");
});

test("rangeDays of the new ranges", () => {
  assert.deepEqual(rangeDays("realtime", 100), { from: 100, to: 100 });
  assert.deepEqual(rangeDays("today", 100), { from: 100, to: 100 });
  assert.deepEqual(rangeDays("yesterday", 100), { from: 99, to: 99 });
  const first = day("2026-03-01");
  assert.deepEqual(rangeDays("mtd", first), { from: first, to: first });
  assert.deepEqual(rangeDays("mtd", day("2026-03-17")), { from: first, to: day("2026-03-17") });
  assert.deepEqual(rangeDays("mtd", day("2027-01-05")), { from: day("2027-01-01"), to: day("2027-01-05") });
});

test("seriesKind", () => {
  assert.deepEqual(["realtime", "today", "yesterday", "7d", "30d", "mtd", "12m"].map(seriesKind), [
    "minute",
    "hour",
    "hour",
    "day",
    "day",
    "day",
    "month",
  ]);
});

test("buckets treats mtd as daily", () => {
  const from = day("2026-03-01");
  const out = buckets([{ day: from + 1, views: 4 }], "mtd", from, from + 2);
  assert.deepEqual(
    out.map((b) => b.views),
    [0, 4, 0],
  );
});

test("hourBuckets for Today", () => {
  const d = day("2026-03-04");
  const now = Date.UTC(2026, 2, 4, 10, 30);
  const out = hourBuckets(
    [
      { hour: d * 24 + 3, views: 5, sessions: 2, visitors: 2, bounces: 1 },
      { hour: d * 24 + 15, views: 9, sessions: 9, visitors: 9, bounces: 9 },
    ],
    d,
    now,
  );
  assert.equal(out.length, 24);
  assert.equal(out[0].label, "00:00");
  assert.equal(out[23].label, "23:00");
  assert.equal(out[3].views, 5);
  assert.equal(out[3].bounces, 1);
  assert.equal(out[4].views, 0);
  assert.equal(out[10].future, false);
  assert.equal(out[11].future, true);
  assert.equal(out[15].views, 0);
  assert.equal(out[10].hour, d * 24 + 10);
  assert.equal(out[0].start, d);
  assert.equal(
    hourBuckets([], d - 1, now).every((b) => !b.future),
    true,
  );
});

test("minuteBuckets", () => {
  const m = Date.UTC(2026, 2, 4, 14, 5) / 60000;
  const out = minuteBuckets([
    { minute: m - 1, views: 1, visitors: 1 },
    { minute: m, views: 3, visitors: 2 },
  ]);
  assert.deepEqual(out, [
    { label: "14:04", minute: m - 1, views: 1, visitors: 1, sessions: 0, bounces: 0, future: false },
    { label: "14:05", minute: m, views: 3, visitors: 2, sessions: 0, bounces: 0, future: false },
  ]);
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
  assert.deepEqual(
    b.map((x) => x.bounces),
    [0, 0, 1, 0, 0, 0, 2],
  );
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
    from: null,
    to: null,
    tz: "local",
  });
  assert.deepEqual(parseParams(`canister=${CANISTER}&site=a&range=12m`), {
    canister: CANISTER,
    site: "a",
    range: "12m",
    metric: "visitors",
    from: null,
    to: null,
    tz: "local",
  });
  assert.equal(parseParams("?canister=NOT_VALID").canister, null);
  assert.deepEqual(parseParams(""), {
    canister: null,
    site: null,
    range: "30d",
    metric: "visitors",
    from: null,
    to: null,
    tz: "local",
  });
  assert.equal(parseParams("?site=Bad_Site!").site, null);
  assert.equal(parseParams(`?site=${"a".repeat(65)}`).site, null);
  assert.equal(parseParams("?range=1y").range, DEFAULT_RANGE);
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
  }
});

test("custom range constants", () => {
  assert.deepEqual(CUSTOM_RANGE, { id: "custom", label: "Custom range…", key: "U", group: 4 });
  assert.equal(HOURLY_DAYS, 7);
  assert.equal(MAX_CUSTOM_DAYS, 396);
  assert.ok(!RANGES.some((r) => r.id === "custom"));
});

test("custom range contract fixture", () => {
  const entries = JSON.parse(readFileSync(new URL("./fixtures/custom-range.json", import.meta.url), "utf8"));
  assert.ok(entries.length >= 7);
  for (const e of entries) {
    assert.deepEqual(parseParams(new URL(e.path, "https://app.example").search), e.params, e.path);
  }
});

test("isoOfDay and dayOfIso", () => {
  assert.equal(isoOfDay(20513), "2026-03-01");
  assert.equal(dayOfIso("2026-03-01"), 20513);
  for (const d of [0, 20513, 20515, 19000]) assert.equal(dayOfIso(isoOfDay(d)), d);
  assert.equal(dayOfIso("2028-02-29"), day("2028-02-29"));
  assert.equal(dayOfIso("2026-02-30"), null);
  assert.equal(dayOfIso("2026-3-1"), null);
  assert.equal(dayOfIso(""), null);
  assert.equal(dayOfIso(null), null);
});

test("rangeDays custom", () => {
  assert.deepEqual(rangeDays("custom", 20600, { from: 20513, to: 20521 }), { from: 20513, to: 20521 });
});

test("seriesKind custom", () => {
  const today = 20600;
  assert.equal(seriesKind("custom"), "day");
  assert.equal(seriesKind("custom", { from: today, to: today, today }), "hour");
  assert.equal(seriesKind("custom", { from: today - 6, to: today - 6, today }), "hour");
  assert.equal(seriesKind("custom", { from: today - 7, to: today - 7, today }), "day");
  assert.equal(seriesKind("custom", { from: 20000, to: 20091, today }), "day");
  assert.equal(seriesKind("custom", { from: 20000, to: 20092, today }), "month");
  assert.equal(seriesKind("12m"), "month");
});

test("buckets month for a long custom range", () => {
  const out = buckets([{ day: day("2026-01-15"), views: 2 }], "custom", day("2025-12-10"), day("2026-03-20"));
  assert.equal(out.length, 4);
  assert.equal(out[1].views, 2);
  assert.equal(buckets([], "custom", day("2026-03-01"), day("2026-03-09")).length, 9);
});

test("noteDays clamps at day 0 and noteBuckets flags the future", async () => {
  const { noteDays, noteBuckets, parseDay, parseParams, NOTE_RANGE, NOTE_SPAN } = await import("./range.js");
  assert.equal(NOTE_RANGE, "note");
  assert.equal(NOTE_SPAN, 7);
  assert.deepEqual(noteDays(20000), { from: 19993, to: 20007 });
  assert.deepEqual(noteDays(7), { from: 0, to: 14 });
  assert.deepEqual(noteDays(3), { from: 0, to: 10 });
  assert.equal(parseDay("?day=0"), 0);
  assert.equal(parseDay("?day=07"), null);
  assert.equal(parseDay(""), null);
  assert.deepEqual(Object.keys(parseParams("?range=note&day=5")), [
    "canister",
    "site",
    "range",
    "metric",
    "from",
    "to",
    "tz",
  ]);
  assert.equal(parseParams("?range=note").range, DEFAULT_RANGE);
  assert.ok(!RANGES.some((r) => r.id === "note"));
  const out = noteBuckets([{ day: 20000, views: 4 }], 20000, 20002);
  assert.equal(out.length, 15);
  assert.deepEqual(
    out.map((b) => b.future),
    out.map((b) => b.start > 20002),
  );
  assert.equal(out[7].views, 4);
  assert.equal(out.filter((b) => b.future).length, 5);
});
