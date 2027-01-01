import assert from "node:assert/strict";
import { test } from "vitest";
import {
  axisLabels,
  barHeights,
  barText,
  brushRange,
  brushText,
  bucketWhen,
  chartLabel,
  firstDataIndex,
  gridLines,
  niceMax,
  noDataLabel,
  partialIndex,
  lineShape,
  plotPoints,
  scaleTop,
  seriesValues,
} from "./plot.ts";
import { type Bucket, hourBuckets, minuteBuckets, type SiteTimeZone } from "./shared.ts";
import { dayHours } from "./site-zone.ts";

const D = 86400000;
const auckland = (since: number | null): SiteTimeZone => ({
  zone: "Pacific/Auckland",
  offsets: [
    { from: 1790431200, minutes: 780 },
    { from: 1806760800, minutes: 720 },
  ],
  setAt: null,
  since,
});
const berlin: SiteTimeZone = {
  zone: "Europe/Berlin",
  offsets: [
    { from: 0, minutes: 60 },
    { from: Date.UTC(2026, 2, 29, 1) / 1000, minutes: 120 },
    { from: Date.UTC(2026, 9, 25, 1) / 1000, minutes: 60 },
  ],
  setAt: null,
  since: null,
};
const berlinDay = (y: number, m: number, d: number) => Date.UTC(y, m, d) / D;
const hourBars = (site: SiteTimeZone, d: number) => {
  const { fromHour, toHour } = dayHours(site.offsets, d);
  return hourBuckets([], d, fromHour, toHour, Date.UTC(2030, 0, 1));
};
const day = (n: number) => Math.floor(Date.UTC(2026, 11, 3) / D) - n;
const mk = (vals: number[], startFn = (i: number) => day(vals.length - 1 - i)): Bucket[] =>
  vals.map((v, i) => ({ label: "", start: startFn(i), views: v * 2, sessions: v, visitors: v, bounces: 0 }));

test("niceMax steps, whole halves and ratios", () => {
  assert.equal(niceMax(21, true), 24);
  assert.equal(niceMax(9, true), 10);
  assert.equal(niceMax(76, true), 80);
  assert.equal(niceMax(0, true), 2);
  assert.equal(niceMax(0, false), 1);
  assert.equal(niceMax(1, false), 1);
  assert.equal(niceMax(2.3, false), 2.4);
  assert.equal(niceMax(-3, false), 1);
  assert.equal(niceMax(81, false), 100);
});

test("barHeights and gridLines", () => {
  assert.deepEqual(barHeights([0, 50, 100], 200), [0, 25, 50]);
  assert.deepEqual(barHeights([5], 0), [0]);
  assert.deepEqual(
    gridLines(2000, "visitors").map((g) => g.label),
    ["2,000", "1,000", "0"],
  );
  assert.deepEqual(
    gridLines(1, "views-per-session").map((g) => g.label),
    ["1.0", "0.5", "0.0"],
  );
});

test("axisLabels for 7d, 30d and 12m", () => {
  const w = axisLabels(mk([1, 2, 3, 4, 5, 6, 7]), "7d").map((l) => l.text);
  assert.deepEqual(w, ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Today"]);
  const m = axisLabels(mk(Array(30).fill(1)), "30d");
  assert.equal(m[0].text, "Nov 4");
  assert.equal(m[7].text, "Nov 11");
  assert.equal(m[21].text, "Nov 25");
  assert.equal(m[26].text, "");
  assert.equal(m[28].text, "");
  assert.equal(m[29].text, "Today");
  assert.equal(m[29].end, true);
  const y = axisLabels(
    mk([1, 2], (i) => Math.floor(Date.UTC(2026, 10 + i, 1) / D)),
    "12m",
  ).map((l) => l.text);
  assert.deepEqual(y, ["Nov", "This month"]);
});

test("chartLabel", () => {
  assert.equal(chartLabel("Visitors", "30d"), "Visitors for each day. Use the arrow keys to read a day.");
  assert.match(chartLabel("Visitors", "12m"), /each month\. .* a month\.$/);
});

test("brushRange clamps, orders and sums inclusive days, trimming future buckets", () => {
  const series = mk([1123, 2000, 3123, 4000, 5000]);
  series[3].future = true;
  series[4].future = true;
  const expected = { from: day(4), to: day(2), first: 0, last: 2, days: 3, visitors: 6246 };
  assert.deepEqual(brushRange(0, 4, series), expected);
  assert.deepEqual(brushRange(8, -1, series), expected);
  assert.deepEqual(brushText(expected), { dates: "Nov 29 to Dec 1", value: "6,246", unit: "visitors in 3 days" });
  assert.equal(brushRange(2, 4, series), null);
});

test("brushRange requires at least two day buckets", () => {
  const series = mk([7, 8, 9]);
  assert.equal(brushRange(1, 1, series), null);
  delete series[1].start;
  assert.equal(brushRange(0, 2, series), null);
  assert.equal(brushRange(0, 1, series), null);
  assert.equal(brushRange(0, 1, []), null);
});

test("barHeights gives null for null values", () => {
  assert.deepEqual(barHeights([null, 0.5, 0], 1), [null, 50, 0]);
});

test("gridLines for bounce-rate reads as percents", () => {
  assert.deepEqual(
    gridLines(0.5, "bounce-rate").map((g) => g.label),
    ["50%", "25%", "0%"],
  );
  assert.deepEqual(
    gridLines(1, "bounce-rate").map((g) => g.label),
    ["100%", "50%", "0%"],
  );
});

test("Today at 10:30 UTC has 11 bars and 13 without", () => {
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets(
    [{ hour: d * 24 + 2, views: 4, sessions: 1, visitors: 1, bounces: 0 }],
    d,
    Date.UTC(2026, 11, 3, 10, 30),
  );
  const h = barHeights(seriesValues(hb, "views"), 10);
  assert.equal(h.filter((x) => x != null).length, 11);
  assert.equal(h.filter((x) => x == null).length, 13);
  assert.equal(h[10] != null && h[11] == null, true);
});

test("axis and chart labels for hour and minute ranges", () => {
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets([], d, Date.UTC(2026, 11, 3, 10));
  for (const rangeId of ["today", "yesterday"]) {
    const labels = axisLabels(hb, rangeId, { kind: "hour", zone: "utc" });
    const texts = labels.map((l) => l.text);
    assert.deepEqual(texts.filter(Boolean), ["00:00", "06:00", "12:00", "18:00"]);
    assert.equal(texts[6], "06:00");
    assert.equal(
      labels.every((l) => !l.end),
      true,
    );
  }
  const mb = minuteBuckets(Array.from({ length: 30 }, (_, i) => ({ minute: 1000 + i, views: 0, visitors: 0 })));
  const r = axisLabels(mb, "realtime");
  assert.deepEqual(
    r.map((l, i) => [i, l.text, l.end]).filter((x) => x[1]),
    [
      [0, "-30 min", false],
      [10, "-20 min", false],
      [20, "-10 min", false],
      [29, "Now", true],
    ],
  );
  const days = mk([1, 2, 3, 4]);
  const m = axisLabels(days, "mtd");
  assert.equal(m[3].text, "Today");
  assert.equal(m[3].end, true);
  assert.equal(chartLabel("Visitors", "today"), "Visitors for each hour (UTC). Use the arrow keys to read an hour.");
  assert.equal(
    chartLabel("Visitors", "yesterday"),
    "Visitors for each hour (UTC). Use the arrow keys to read an hour.",
  );
  assert.match(chartLabel("Visitors", "realtime"), /each minute\./);
  assert.match(chartLabel("Visitors", "mtd"), /each day\./);
  for (const [rangeId, series] of [
    ["7d", mk(Array(7).fill(1))],
    ["30d", mk(Array(30).fill(1))],
    ["12m", mk([1, 2], (i) => Math.floor(Date.UTC(2026, 10 + i, 1) / D))],
    ["realtime", mb],
  ] as const) {
    assert.equal(
      axisLabels(series, rangeId).some((l) => l.text.includes("UTC")),
      false,
    );
    assert.equal(chartLabel("Visitors", rangeId).includes("UTC"), false);
  }
});

test("barText for a day, an hour, a minute, a month, a future bucket and null", () => {
  assert.equal(
    barText({ start: Math.floor(Date.UTC(2026, 11, 1) / D), visitors: 42 }, "visitors", "30d"),
    "Tuesday, Dec 1: 42 visitors.",
  );
  assert.equal(
    barText({ start: Math.floor(Date.UTC(2026, 11, 1) / D), visitors: 1 }, "visitors", "7d"),
    "Tuesday, Dec 1: 1 visitor.",
  );
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets(
    [
      { hour: d * 24 + 9, views: 4, sessions: 1, visitors: 1, bounces: 0 },
      { hour: d * 24 + 23, views: 2, sessions: 1, visitors: 1, bounces: 0 },
    ],
    d,
    Date.UTC(2026, 11, 3, 23, 30),
  );
  assert.equal(barText(hb[9], "views", "today"), "from 09:00 to 10:00 UTC: 4 page views.");
  assert.equal(barText(hb[23], "views", "today"), "from 23:00 to 00:00 UTC: 2 page views.");
  const mb = minuteBuckets([{ minute: 9 * 60 + 5, views: 3, visitors: 2 }]);
  assert.equal(barText(mb[0], "visitors", "realtime"), "09:05 UTC: 2 visitors.");
  const m = { start: Math.floor(Date.UTC(2026, 11, 1) / D), visitors: 5, sessions: 5, views: 5 };
  assert.equal(barText(m, "visitors", "12m"), "December: 5 visitors.");
  assert.equal(barText({ ...m, future: true }, "visitors", "30d"), "Tuesday, Dec 1: no data.");
  assert.equal(barText({ ...m, sessions: 0, bounces: 0 }, "bounce-rate", "30d"), "Tuesday, Dec 1: no data.");
  assert.equal(barText({ ...m, sessions: 4, bounces: 1 }, "bounce-rate", "30d"), "Tuesday, Dec 1: 25% bounce rate.");
});

test("scale labels follow the data and bounce rates stay within 100%", () => {
  for (const [max, top, half] of [
    [21, "24", "12"],
    [9, "10", "5"],
    [76, "80", "40"],
  ] as const) {
    assert.deepEqual(
      gridLines(scaleTop([max, 1], "visitors"), "visitors").map(({ label }) => label),
      [top, half, "0"],
    );
  }
  assert.equal(scaleTop([0.9, 1.1], "bounce-rate"), 1);
  assert.equal(scaleTop([null, null], "bounce-rate"), 1);
  assert.equal(scaleTop([2.3], "views-per-session"), 2.4);
  assert.equal(scaleTop([92], "visit-duration"), 120);
  assert.equal(scaleTop([45], "visit-duration"), 60);
  assert.equal(scaleTop([4000], "visit-duration"), 7200);
  assert.deepEqual(
    gridLines(scaleTop([92], "visit-duration"), "visit-duration").map(({ label }) => label),
    ["2m 00s", "1m 00s", "0s"],
  );
  assert.equal(
    barText(
      { start: Math.floor(Date.UTC(2026, 11, 1) / D), seconds: 184, durationSessions: 2 },
      "visit-duration",
      "30d",
    ),
    "Tuesday, Dec 1: 1m 32s visit duration.",
  );
  assert.equal(
    barText({ start: Math.floor(Date.UTC(2026, 11, 1) / D) }, "visit-duration", "30d"),
    "Tuesday, Dec 1: no data.",
  );
});

test("points sit in the middle of their slots and keep zeros and gaps distinct", () => {
  const { points, slot } = plotPoints([10, 0, null, 20], 20, { width: 100, height: 100 });
  assert.equal(slot, 25);
  assert.deepEqual(points, [{ x: 12.5, y: 50 }, { x: 37.5, y: 100 }, null, { x: 87.5, y: 0 }]);
  assert.deepEqual(plotPoints([], 20, { width: 100, height: 100 }), { points: [], slot: 0 });
});

test("a line is one path for each run of points, with an area down to the zero line", () => {
  const { points } = plotPoints([10, 20, 0, 10, 20, 10, 0], 20, { width: 700, height: 100 });
  const shape = lineShape(points, 100);
  assert.equal(shape.line, "M50 50L150 0L250 100L350 50L450 0L550 50L650 100");
  assert.equal(shape.area, "M50 100L50 50L150 0L250 100L350 50L450 0L550 50L650 100L650 100Z");
  assert.equal(shape.dotted, "");
  assert.deepEqual(shape.dots, []);
});

test("a gap splits the line, and a point that stands alone gets a dot", () => {
  const { points } = plotPoints([10, 20, null, 10, null, 20, 10, 0, 0, 0], 20, { width: 1000, height: 100 });
  const shape = lineShape(points, 100);
  assert.equal(shape.line, "M50 50L150 0M550 0L650 50L750 100L850 100L950 100");
  assert.deepEqual(shape.dots, [3]);
  assert.equal(shape.area.split("Z").length - 1, 2);
});

test("the segment to the bucket that still fills is dotted", () => {
  const { points } = plotPoints([10, 20, 10, 0, 10, 20, 10, null], 20, { width: 800, height: 100 });
  const shape = lineShape(points, 100, 6);
  assert.equal(shape.line, "M50 50L150 0L250 50L350 100L450 50L550 0");
  assert.equal(shape.dotted, "M550 0L650 50");
  assert.match(shape.area, /L650 50L650 100Z$/);
});

test("few points get a dot each, and one point is only a dot", () => {
  const few = lineShape(plotPoints([10, 20, 10], 20, { width: 300, height: 100 }).points, 100, 2);
  assert.deepEqual(few.dots, [0, 1, 2]);
  assert.equal(few.line, "M50 50L150 0");
  assert.equal(few.dotted, "M150 0L250 50");
  const one = lineShape(plotPoints([null, null, 10], 20, { width: 300, height: 100 }).points, 100, 2);
  assert.deepEqual(one, { line: "", dotted: "", area: "", dots: [2] });
  // Two points, the second still fills: the first has no solid segment, so it gets a dot.
  const pair = lineShape(plotPoints([...Array(8).fill(null), 10, 20], 20, { width: 1000, height: 100 }).points, 100, 9);
  assert.equal(pair.line, "");
  assert.equal(pair.dotted, "M850 50L950 0");
  assert.deepEqual(pair.dots, [8, 9]);
});

test("the first slot with data marks the days before the first stored day", () => {
  const series = mk([0, 0, 0, 4, 5]).map((b, i) => ({ ...b, start: 100 + i }));
  assert.equal(firstDataIndex(series, 103), 3);
  assert.equal(firstDataIndex(series, 100), 0);
  assert.equal(firstDataIndex(series, 90), 0);
  assert.equal(firstDataIndex(series, 200), 0);
  assert.equal(firstDataIndex(series, null), 0);
  // Months: the month that holds the first stored day.
  const months = mk([0, 0, 7]).map((b, i) => ({ ...b, start: 100 + 30 * i }));
  assert.equal(firstDataIndex(months, 145, true), 1);
  assert.equal(firstDataIndex(months, 175, true), 2);
  assert.equal(firstDataIndex(months, 90, true), 0);
  assert.equal(noDataLabel(Date.UTC(2026, 11, 3) / D), "No data before Dec 3");
});

test("the partial bucket is today, this month or this hour, and none for minutes", () => {
  const today = Math.floor(Date.UTC(2026, 11, 6) / D);
  const days = mk([1, 2, 3]).map((b, i) => ({ ...b, start: today - 2 + i }));
  assert.equal(partialIndex(days, "day", today, 0), 2);
  assert.equal(partialIndex(days, "day", today + 5, 0), -1);
  const months = [Date.UTC(2026, 10, 1), Date.UTC(2026, 11, 1)].map((t) => ({ ...mk([1])[0], start: t / D }));
  assert.equal(partialIndex(months, "month", today, 0), 1);
  assert.equal(partialIndex(months.slice(0, 1), "month", today, 0), -1);
  const now = Date.UTC(2026, 11, 6, 15, 0, 40);
  const hours = [14, 15, 16].map((h) => ({ ...mk([1])[0], hour: Math.floor(Date.UTC(2026, 11, 6, h) / 3600000) }));
  assert.equal(partialIndex(hours, "hour", today, now), 1);
  assert.equal(partialIndex(hours, "minute", today, now), -1);
});

test("custom and note ranges label actual dates, and hourly ticks follow the selected zone", () => {
  assert.deepEqual(
    axisLabels(mk([1, 2]), "custom", { kind: "day" }).map(({ text }) => text),
    ["Dec 2", "Dec 3"],
  );
  assert.deepEqual(
    axisLabels(mk(Array(8).fill(1)), "note", { kind: "day" })
      .filter(({ text }) => text)
      .map(({ text }) => text),
    ["Nov 26", "Dec 3"],
  );
  const site = auckland(null);
  const { fromHour, toHour } = dayHours(site.offsets, day(0));
  const hours = hourBuckets([], day(0), fromHour, toHour, Date.UTC(2026, 11, 5));
  const labels = (zone: "local" | "utc") =>
    axisLabels(hours, "today", { kind: "hour", zone, site })
      .filter(({ text }) => text)
      .map(({ text }) => text);
  assert.deepEqual(labels("local"), ["00:00", "06:00", "12:00", "18:00"]);
  assert.deepEqual(labels("utc"), ["11:00", "17:00", "23:00", "05:00"]);
});

test("hour labels of a 23-hour day, a 25-hour day and UTC+13", () => {
  const texts = (bars: Bucket[], zone: "local" | "utc", site: SiteTimeZone) =>
    axisLabels(bars, "today", { kind: "hour", zone, site })
      .map(({ text }, i) => [i, text])
      .filter(([, text]) => text);

  const short = hourBars(berlin, berlinDay(2026, 2, 29));
  assert.equal(short.length, 23);
  assert.deepEqual(texts(short, "local", berlin), [
    [0, "00:00"],
    [6, "07:00"],
    [12, "13:00"],
    [18, "19:00"],
  ]);

  const long = hourBars(berlin, berlinDay(2026, 9, 25));
  assert.equal(long.length, 25);
  assert.deepEqual(texts(long, "local", berlin), [
    [0, "00:00"],
    [6, "05:00"],
    [12, "11:00"],
    [18, "17:00"],
    [24, "23:00"],
  ]);

  const nz = auckland(null);
  const nzBars = hourBars(nz, berlinDay(2026, 11, 7));
  assert.equal(nzBars.length, 24);
  assert.deepEqual(texts(nzBars, "local", nz), [
    [0, "00:00"],
    [6, "06:00"],
    [12, "12:00"],
    [18, "18:00"],
  ]);
  assert.deepEqual(texts(nzBars, "utc", nz), [
    [0, "11:00"],
    [6, "17:00"],
    [12, "23:00"],
    [18, "05:00"],
  ]);
});

test("barText and chartLabel use the site zone name", () => {
  const nz = auckland(null);
  const bars = hourBars(nz, berlinDay(2026, 11, 7));
  const b = { ...bars[0], views: 3 };
  assert.equal(
    barText(b, "views", "today", "hour", "local", nz),
    "from 00:00 to 01:00 on Mon, Dec 7 (Pacific/Auckland): 3 page views.",
  );
  assert.equal(barText(b, "views", "today", "hour", "utc", nz), "from 11:00 to 12:00 UTC: 3 page views.");
  assert.equal(
    chartLabel("Visitors", "today", "hour", "local", nz),
    "Visitors for each hour (Pacific/Auckland). Use the arrow keys to read an hour.",
  );
  assert.equal(
    chartLabel("Visitors", "today", "hour", "utc", nz),
    "Visitors for each hour (UTC). Use the arrow keys to read an hour.",
  );
});

test("bucketWhen names a day, a month, an hour and a minute", () => {
  const start = Math.floor(Date.UTC(2026, 10, 30) / D);
  assert.equal(bucketWhen({ start }, "day"), "Monday, Nov 30");
  assert.equal(bucketWhen({ start }, "day", "utc", undefined, true), "Nov 30");
  assert.equal(bucketWhen({ start }, "month"), "November");
  assert.equal(bucketWhen({ start, hour: start * 24 + 14 }, "hour"), "from 14:00 to 15:00 UTC");
  assert.equal(bucketWhen({ minute: 5, label: "14:05" }, "minute"), "14:05 UTC");
});

test("a long custom range marks the labels that a phone has no room for", () => {
  const series = mk(Array.from({ length: 90 }, () => 1));
  const labels = axisLabels(series, "custom", { kind: "day" }).filter(({ text }) => text);
  assert.equal(labels.length, 13);
  assert.equal(labels.filter(({ minor }) => !minor).length, 5);
});
