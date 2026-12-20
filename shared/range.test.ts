import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import {
  RANGES,
  DEFAULT_RANGE,
  todayDay,
  rangeDays,
  seriesKind,
  hourBuckets,
  minuteBuckets,
  buckets,
  noteBuckets,
  parseParams,
  formatNumber,
  isoOfDay,
  dayOfIso,
  CUSTOM_RANGE,
  HOURLY_DAYS,
  MAX_CUSTOM_DAYS,
} from "./range.ts";

const day = (iso) => Date.parse(iso) / 86400000;
const CANISTER = "rrkah-fqaaa-aaaaa-aaaaq-cai";

test("constants", () => {
  expect(RANGES.map((r) => r.id)).toStrictEqual(["realtime", "today", "yesterday", "7d", "30d", "mtd", "12m"]);
  expect(RANGES.map((r) => r.key)).toStrictEqual(["R", "D", "E", "W", "T", "M", "L"]);
  expect(RANGES.map((r) => r.group)).toStrictEqual([1, 1, 1, 2, 2, 3, 3]);
  expect(RANGES.map((r) => r.label)).toStrictEqual([
    "Realtime",
    "Today",
    "Yesterday",
    "Last 7 days",
    "Last 30 days",
    "Month to date",
    "Last 12 months",
  ]);
  expect(RANGES.map((r) => r.short)).toStrictEqual([
    "Realtime",
    "Today",
    "Yesterday",
    "7 days",
    "30 days",
    "This month",
    "12 months",
  ]);
  expect(RANGES.map((r) => r.phrase)).toStrictEqual([
    "right now",
    "today",
    "yesterday",
    "last 7 days",
    "last 30 days",
    "this month",
    "last 12 months",
  ]);
  expect(DEFAULT_RANGE).toBe("30d");
});

test("parseParams reads every range id", () => {
  for (const r of RANGES) expect(parseParams(`?range=${r.id}`).range).toBe(r.id);
  expect(parseParams("?range=nope").range).toBe("30d");
});

test("rangeDays of the new ranges", () => {
  expect(rangeDays("realtime", 100)).toStrictEqual({ from: 100, to: 100 });
  expect(rangeDays("today", 100)).toStrictEqual({ from: 100, to: 100 });
  expect(rangeDays("yesterday", 100)).toStrictEqual({ from: 99, to: 99 });
  const first = day("2026-03-01");
  expect(rangeDays("mtd", first)).toStrictEqual({ from: first, to: first });
  expect(rangeDays("mtd", day("2026-03-17"))).toStrictEqual({ from: first, to: day("2026-03-17") });
  expect(rangeDays("mtd", day("2027-01-05"))).toStrictEqual({ from: day("2027-01-01"), to: day("2027-01-05") });
});

test("seriesKind", () => {
  expect(["realtime", "today", "yesterday", "7d", "30d", "mtd", "12m"].map(seriesKind)).toStrictEqual([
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
  expect(out.map((b) => b.views)).toStrictEqual([0, 4, 0]);
});

test("hourBuckets for 23, 24 and 25 hours and future hours", () => {
  const d = day("2026-03-04");
  const now = Date.UTC(2026, 2, 4, 10, 30);
  const from = d * 24;
  const out = hourBuckets(
    [
      { hour: from + 3, views: 5, sessions: 2, visitors: 2, bounces: 1 },
      { hour: from + 15, views: 9, sessions: 9, visitors: 9, bounces: 9 },
    ],
    d,
    from,
    from + 23,
    now,
  );
  expect(out.length).toBe(24);
  expect(out[3].views).toBe(5);
  expect(out[3].bounces).toBe(1);
  expect(out[4].views).toBe(0);
  expect(out[10].future).toBe(false);
  expect(out[11].future).toBe(true);
  expect(out[15].views).toBe(0);
  expect(out[10].hour).toBe(from + 10);
  expect(out[0].start).toBe(d);
  expect(hourBuckets([], d - 1, (d - 1) * 24, (d - 1) * 24 + 23, now).every((b) => !b.future)).toBe(true);

  const spring = hourBuckets(
    [{ hour: from + 22, views: 2, sessions: 1, visitors: 1, bounces: 0 }],
    d,
    from,
    from + 22,
    Infinity,
  );
  expect(spring.length).toBe(23);
  expect(spring[0].hour).toBe(from);
  expect(spring[22]).toMatchObject({ start: d, hour: from + 22, views: 2, future: false });

  const fall = hourBuckets(
    [{ hour: from + 24, views: 7, sessions: 2, visitors: 2, bounces: 0 }],
    d,
    from,
    from + 24,
    Infinity,
  );
  expect(fall.length).toBe(25);
  expect(fall[24]).toMatchObject({ start: d, hour: from + 24, views: 7, future: false });
});

test("minuteBuckets", () => {
  const m = Date.UTC(2026, 2, 4, 14, 5) / 60000;
  const out = minuteBuckets([
    { minute: m - 1, views: 1, visitors: 1 },
    { minute: m, views: 3, visitors: 2 },
  ]);
  expect(out).toStrictEqual([
    { label: "14:04", minute: m - 1, views: 1, visitors: 1, sessions: 0, bounces: 0, future: false },
    { label: "14:05", minute: m, views: 3, visitors: 2, sessions: 0, bounces: 0, future: false },
  ]);
});

test("todayDay at a UTC midnight boundary", () => {
  const midnight = Date.UTC(2026, 2, 4);
  expect(todayDay(midnight - 1)).toBe(midnight / 86400000 - 1);
  expect(todayDay(midnight)).toBe(midnight / 86400000);
  expect(todayDay(midnight + 86400000 - 1)).toBe(midnight / 86400000);
  expect(typeof todayDay()).toBe("number");
});

test("rangeDays for each range", () => {
  expect(rangeDays("7d", 100)).toStrictEqual({ from: 94, to: 100 });
  expect(rangeDays("30d", 100)).toStrictEqual({ from: 71, to: 100 });
  expect(rangeDays("12m", 1000)).toStrictEqual({ from: 636, to: 1000 });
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
  expect(b.length).toBe(7);
  expect(b.map((x) => x.start)).toStrictEqual([0, 1, 2, 3, 4, 5, 6].map((i) => from + i));
  expect(b[0].label).toBe("Mar 4");
  expect(b[6]).toStrictEqual({ label: "Mar 10", start: today, views: 5, sessions: 3, visitors: 2, bounces: 2 });
  expect(b[2].views).toBe(1);
  expect(b[1].views).toBe(0);
  expect(b.map((x) => x.bounces)).toStrictEqual([0, 0, 1, 0, 0, 0, 2]);
  expect(buckets([], "30d", 0, 29).length).toBe(30);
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
  expect(b.length === 12 || b.length === 13).toBeTruthy();
  expect(b.at(-1).label).toBe("Mar 2026");
  expect(b.at(-1).start).toBe(day("2026-03-01"));
  expect(b.at(-1).views).toBe(3);
  expect(b.at(-1).bounces).toBe(3);
  const jan = b.find((x) => x.label === "Jan 2026");
  expect([jan.views, jan.sessions, jan.visitors, jan.bounces]).toStrictEqual([10, 7, 5, 1]);
  expect(b.find((x) => x.label === "Feb 2026").views).toBe(0);
});

test("buckets spans a year change", () => {
  const to = day("2026-02-10");
  const { from } = rangeDays("12m", to);
  const b = buckets([{ day: day("2025-12-31"), views: 7, sessions: 1, visitors: 1 }], "12m", from, to);
  const labels = b.map((x) => x.label);
  const i = labels.indexOf("Dec 2025");
  expect(labels.slice(i, i + 3)).toStrictEqual(["Dec 2025", "Jan 2026", "Feb 2026"]);
  expect(b[i].views).toBe(7);
  expect(b.every((x, k) => k === 0 || x.start > b[k - 1].start)).toBeTruthy();
  const d = buckets([], "7d", day("2025-12-29"), day("2026-01-04"));
  expect([d[2].label, d[3].label]).toStrictEqual(["Dec 31", "Jan 1"]);
});

test("parseParams", () => {
  expect(parseParams(`?canister=${CANISTER}&site=my-site&range=7d`)).toStrictEqual({
    canister: CANISTER,
    site: "my-site",
    range: "7d",
    metric: "visitors",
    from: null,
    to: null,
    tz: "local",
  });
  expect(parseParams(`canister=${CANISTER}&site=a&range=12m`)).toStrictEqual({
    canister: CANISTER,
    site: "a",
    range: "12m",
    metric: "visitors",
    from: null,
    to: null,
    tz: "local",
  });
  expect(parseParams("?canister=NOT_VALID").canister).toBe(null);
  expect(parseParams("")).toStrictEqual({
    canister: null,
    site: null,
    range: "30d",
    metric: "visitors",
    from: null,
    to: null,
    tz: "local",
  });
  expect(parseParams("?site=Bad_Site!").site).toBe(null);
  expect(parseParams(`?site=${"a".repeat(65)}`).site).toBe(null);
  expect(parseParams("?range=1y").range).toBe(DEFAULT_RANGE);
});

test("formatNumber", () => {
  expect(formatNumber(12345)).toBe("12,345");
  expect(formatNumber(0)).toBe("0");
});

test("params contract fixture", () => {
  const entries = JSON.parse(readFileSync(new URL("./fixtures/params.json", import.meta.url), "utf8"));
  expect(entries.length >= 6).toBeTruthy();
  for (const e of entries) {
    expect(parseParams(e.search), e.search).toStrictEqual(e.params);
  }
});

test("custom range constants", () => {
  expect(CUSTOM_RANGE).toStrictEqual({ id: "custom", label: "Custom range…", key: "U", group: 4 });
  expect(HOURLY_DAYS).toBe(7);
  expect(MAX_CUSTOM_DAYS).toBe(396);
  expect(!RANGES.some((r) => r.id === "custom")).toBeTruthy();
});

test("custom range contract fixture", () => {
  const entries = JSON.parse(readFileSync(new URL("./fixtures/custom-range.json", import.meta.url), "utf8"));
  expect(entries.length >= 7).toBeTruthy();
  for (const e of entries) {
    expect(parseParams(new URL(e.path, "https://app.example").search), e.path).toStrictEqual(e.params);
  }
});

test("isoOfDay and dayOfIso", () => {
  expect(isoOfDay(20513)).toBe("2026-03-01");
  expect(dayOfIso("2026-03-01")).toBe(20513);
  for (const d of [0, 20513, 20515, 19000]) expect(dayOfIso(isoOfDay(d))).toBe(d);
  expect(dayOfIso("2028-02-29")).toBe(day("2028-02-29"));
  expect(dayOfIso("2026-02-30")).toBe(null);
  expect(dayOfIso("2026-3-1")).toBe(null);
  expect(dayOfIso("")).toBe(null);
  expect(dayOfIso(null)).toBe(null);
});

test("rangeDays custom", () => {
  expect(rangeDays("custom", 20600, { from: 20513, to: 20521 })).toStrictEqual({ from: 20513, to: 20521 });
});

test("seriesKind custom", () => {
  const today = 20600;
  expect(seriesKind("custom")).toBe("day");
  expect(seriesKind("custom", { from: today, to: today, today })).toBe("hour");
  expect(seriesKind("custom", { from: today - 6, to: today - 6, today })).toBe("hour");
  expect(seriesKind("custom", { from: today - 7, to: today - 7, today })).toBe("day");
  expect(seriesKind("custom", { from: 20000, to: 20091, today })).toBe("day");
  expect(seriesKind("custom", { from: 20000, to: 20092, today })).toBe("month");
  expect(seriesKind("12m")).toBe("month");
});

test("buckets month for a long custom range", () => {
  const out = buckets([{ day: day("2026-01-15"), views: 2 }], "custom", day("2025-12-10"), day("2026-03-20"));
  expect(out.length).toBe(4);
  expect(out[1].views).toBe(2);
  expect(buckets([], "custom", day("2026-03-01"), day("2026-03-09")).length).toBe(9);
});

test("noteDays clamps at day 0 and noteBuckets flags the future", async () => {
  const { noteDays, noteBuckets, parseDay, parseParams, NOTE_RANGE, NOTE_SPAN } = await import("./range.ts");
  expect(NOTE_RANGE).toBe("note");
  expect(NOTE_SPAN).toBe(7);
  expect(noteDays(20000)).toStrictEqual({ from: 19993, to: 20007 });
  expect(noteDays(7)).toStrictEqual({ from: 0, to: 14 });
  expect(noteDays(3)).toStrictEqual({ from: 0, to: 10 });
  expect(parseDay("?day=0")).toBe(0);
  expect(parseDay("?day=07")).toBe(null);
  expect(parseDay("")).toBe(null);
  expect(Object.keys(parseParams("?range=note&day=5"))).toStrictEqual([
    "canister",
    "site",
    "range",
    "metric",
    "from",
    "to",
    "tz",
  ]);
  expect(parseParams("?range=note").range).toBe(DEFAULT_RANGE);
  expect(!RANGES.some((r) => r.id === "note")).toBeTruthy();
  const out = noteBuckets([{ day: 20000, views: 4 }], 20000, 20002);
  expect(out.length).toBe(15);
  expect(out.map((b) => b.future)).toStrictEqual(out.map((b) => b.start > 20002));
  expect(out[7].views).toBe(4);
  expect(out.filter((b) => b.future).length).toBe(5);
});

test("buckets and noteBuckets attach durations per day and per month", () => {
  const d1 = day("2026-01-10");
  const d2 = day("2026-01-20");
  const d3 = day("2026-02-05");
  const rows = [
    { day: d1, views: 10, sessions: 4, visitors: 3, bounces: 1 },
    { day: d2, views: 20, sessions: 6, visitors: 5, bounces: 1 },
    { day: d3, views: 15, sessions: 5, visitors: 4, bounces: 0 },
  ];
  const durations = [
    { day: d2, seconds: 600 },
    { day: d3, seconds: 0 },
  ];

  // Daily buckets: d1 has no duration row, d2 has 600s/6, d3 has 0s/5
  const daily = buckets(rows, "custom", d1, d3, durations);
  const b1 = daily.find((b) => b.start === d1);
  const b2 = daily.find((b) => b.start === d2);
  const b3 = daily.find((b) => b.start === d3);
  expect(b1.seconds).toBe(undefined);
  expect(b1.durationSessions).toBe(undefined);
  expect(b2.seconds).toBe(600);
  expect(b2.durationSessions).toBe(6);
  expect(b3.seconds).toBe(0);
  expect(b3.durationSessions).toBe(5);

  // Month buckets: Jan leaves out d1 (no duration row) from durationSessions
  const monthly = buckets(rows, "12m", day("2025-03-01"), day("2026-02-28"), durations);
  const jan = monthly.find((b) => b.label === "Jan 2026");
  const feb = monthly.find((b) => b.label === "Feb 2026");
  expect(jan.sessions).toBe(10);
  expect(jan.seconds).toBe(600);
  expect(jan.durationSessions).toBe(6);
  expect(feb.seconds).toBe(0);
  expect(feb.durationSessions).toBe(5);

  // noteBuckets forwards durations
  const noted = noteBuckets(rows, d2, d3, durations);
  expect(noted[7].seconds).toBe(600);
  expect(noted[7].durationSessions).toBe(6);
});
