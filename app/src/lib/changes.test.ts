import { describe, expect, it } from "vitest";
import { type Compare, compareParam, hourTotals, previousPeriod, readCompare } from "./changes.ts";
import compareUrls from "./compare-url.json";
import { rangeDays } from "./shared.ts";
import { dayHours } from "./site-zone.ts";
import { zoneOffsets } from "./zone-offsets.ts";

describe("previousPeriod", () => {
  const DAY = 86400000;
  const d = (y: number, m: number, day: number) => Date.UTC(y, m - 1, day) / DAY;
  const today = 20500;
  const oldestDay = today - 395;
  const base = { today, oldestDay, nowMs: today * DAY + 9.5 * 3600000 };
  const p = (rangeId: string, from: number, to: number, extra: Partial<typeof base> & { compare?: Compare } = {}) =>
    previousPeriod({ ...base, ...extra, rangeId, from, to });

  it("today compares complete hours", () => {
    const hours = {
      kind: "hours",
      fromHour: today * 24,
      toHour: today * 24 + 8,
      prevDay: today - 1,
      prevFromHour: (today - 1) * 24,
      prevToHour: (today - 1) * 24 + 8,
    };
    expect(p("today", today, today)).toMatchObject(hours);
    expect(p("custom", today, today)).toMatchObject(hours);
    expect(p("today", today, today, { nowMs: today * DAY + 30 * 60000 })).toBeNull();
  });

  it("today compares complete hours in UTC+13 and UTC-8 and caps at previous day toHour", () => {
    const auckland = [
      { from: 1790431200, minutes: 780 },
      { from: 1806760800, minutes: 720 },
    ];
    const dec7 = d(2026, 12, 7);
    // 2026-12-06T15:00:40Z = 04:00:40 NZDT on Dec 7 -> 4 completed hours (00..03 local)
    const nzNow = Date.UTC(2026, 11, 6, 15, 0, 40);
    const nzToday = dayHours(auckland, dec7);
    const nzPrev = dayHours(auckland, dec7 - 1);
    expect(
      previousPeriod({
        rangeId: "today",
        from: dec7,
        to: dec7,
        today: dec7,
        nowMs: nzNow,
        oldestDay: 0,
        offsets: auckland,
      }),
    ).toMatchObject({
      kind: "hours",
      fromHour: nzToday.fromHour,
      toHour: nzToday.fromHour + 3,
      prevDay: dec7 - 1,
      prevFromHour: nzPrev.fromHour,
      prevToHour: nzPrev.fromHour + 3,
    });
    // 30 min after NZDT midnight -> k = 0 -> null
    expect(
      previousPeriod({
        rangeId: "today",
        from: dec7,
        to: dec7,
        today: dec7,
        nowMs: Date.UTC(2026, 11, 6, 11, 30, 0),
        oldestDay: 0,
        offsets: auckland,
      }),
    ).toBeNull();

    // UTC-8 (America/Los_Angeles winter): 2026-12-06T10:30:00Z = 02:30 PST -> 2 completed hours
    const laWinter = [{ from: 0, minutes: -480 }];
    const dec6 = d(2026, 12, 6);
    const laToday = dayHours(laWinter, dec6);
    const laPrev = dayHours(laWinter, dec6 - 1);
    expect(
      previousPeriod({
        rangeId: "custom",
        from: dec6,
        to: dec6,
        today: dec6,
        nowMs: Date.UTC(2026, 11, 6, 10, 30, 0),
        oldestDay: 0,
        offsets: laWinter,
      }),
    ).toMatchObject({
      kind: "hours",
      fromHour: laToday.fromHour,
      toHour: laToday.fromHour + 1,
      prevDay: dec6 - 1,
      prevFromHour: laPrev.fromHour,
      prevToHour: laPrev.fromHour + 1,
    });

    // Day after 23-hour spring-forward day (2026-03-09 at 23:30 PDT = 23 completed hours, prev day has 23 hours)
    const la2026 = zoneOffsets("America/Los_Angeles", Date.UTC(2026, 0, 1));
    const mar9 = d(2026, 3, 9);
    const mar9Hours = dayHours(la2026, mar9);
    const mar8Hours = dayHours(la2026, mar9 - 1);
    expect(
      previousPeriod({
        rangeId: "today",
        from: mar9,
        to: mar9,
        today: mar9,
        nowMs: Date.UTC(2026, 2, 10, 6, 30, 0), // 23:30 PDT -> k = 23
        oldestDay: 0,
        offsets: la2026,
      }),
    ).toMatchObject({
      kind: "hours",
      fromHour: mar9Hours.fromHour,
      toHour: mar9Hours.fromHour + 22,
      prevDay: mar9 - 1,
      prevFromHour: mar8Hours.fromHour,
      prevToHour: mar8Hours.toHour,
    });
  });

  it("month to date uses the first days of the previous month", () => {
    expect(p("mtd", d(2026, 3, 1), d(2026, 3, 10), { oldestDay: 0 })).toMatchObject({
      kind: "days",
      from: d(2026, 2, 1),
      to: d(2026, 2, 10),
    });
    expect(p("mtd", d(2026, 1, 1), d(2026, 1, 10), { oldestDay: 0 })).toMatchObject({
      kind: "days",
      from: d(2025, 12, 1),
      to: d(2025, 12, 10),
    });
    expect(p("mtd", d(2026, 5, 1), d(2026, 5, 31), { oldestDay: 0 })).toBeNull();
    expect(p("mtd", d(2026, 3, 1), d(2026, 3, 29), { oldestDay: 0 })).toBeNull();
  });

  it("applies retention", () => {
    expect(p("12m", today - 364, today)).toBeNull();
    const span = 10;
    const from = oldestDay + span;
    expect(p("custom", from, from + span - 1)).toMatchObject({ kind: "days", from: oldestDay, to: from - 1 });
    expect(p("custom", from - 1, from + span - 2)).toBeNull();
  });

  it("uses the span before from for other ranges", () => {
    expect(p("7d", today - 6, today)).toMatchObject({ kind: "days", from: today - 13, to: today - 7 });
    expect(p("30d", today - 29, today)).toMatchObject({ kind: "days", from: today - 59, to: today - 30 });
    expect(p("yesterday", today - 1, today - 1)).toMatchObject({ kind: "days", from: today - 2, to: today - 2 });
  });

  it.each(["7d", "30d", "mtd", "12m", "custom"])("shifts the %s day bounds by 364 days", (rangeId) => {
    const { from, to } = rangeDays(rangeId, today, { from: today - 4, to: today - 2 });
    expect(p(rangeId, from, to, { compare: { mode: "year" }, oldestDay: 0 })).toMatchObject({
      kind: "days",
      from: from - 364,
      to: to - 364,
      label: "the same days last year",
    });
  });

  it.each([
    ["today", today, 9],
    ["yesterday", today - 1, 24],
    ["custom", today, 9],
    ["custom", today - 2, 24],
  ] as const)("compares %s hourly against the same weekday last year", (rangeId, day, hours) => {
    const prevDay = day - 364;
    expect(p(rangeId, day, day, { compare: { mode: "year" } })).toMatchObject({
      kind: "hours",
      fromHour: day * 24,
      toHour: day * 24 + hours - 1,
      prevDay,
      prevFromHour: prevDay * 24,
      prevToHour: prevDay * 24 + hours - 1,
      label: "the same weekday last year",
    });
  });

  it("applies retention to year ranges and to elapsed hours", () => {
    expect(p("12m", today - 364, today, { compare: { mode: "year" } })).toBeNull();
    expect(p("today", today, today, { oldestDay: today })).toBeNull();
    expect(p("today", today, today, { compare: { mode: "year" }, oldestDay: today - 363 })).toBeNull();
  });

  it("compares a day view with the picked bounds, regardless of the current span", () => {
    const from = d(2025, 12, 27);
    const to = d(2026, 1, 4);
    const dates = "Dec 27, 2025 – Jan 4";
    expect(p("7d", today - 6, today, { compare: { mode: "custom", from, to } })).toEqual({
      kind: "days",
      from,
      to,
      label: dates,
      dates,
    });
  });

  it.each([
    ["today", today, 9],
    ["custom", today - 2, 24],
  ] as const)("compares %s hourly using only the first picked day", (rangeId, day, hours) => {
    const from = d(2026, 1, 5);
    const dates = "Mon, Jan 5";
    expect(p(rangeId, day, day, { compare: { mode: "custom", from, to: from + 4 } })).toEqual({
      kind: "hours",
      fromHour: day * 24,
      toHour: day * 24 + hours - 1,
      prevDay: from,
      prevFromHour: from * 24,
      prevToHour: from * 24 + hours - 1,
      label: dates,
      dates,
    });
  });

  it("rejects custom comparisons that start before retention", () => {
    const compare = { mode: "custom", from: oldestDay - 1, to: oldestDay } as const;
    expect(p("7d", today - 6, today, { compare })).toBeNull();
    expect(p("today", today, today, { compare })).toBeNull();
  });

  it("formats dates in UTC and adds the year to each endpoint as needed", () => {
    const oct6 = d(2026, 10, 6);
    const jan10 = d(2026, 1, 10);
    expect(p("today", oct6, oct6, { today: oct6, nowMs: oct6 * DAY + 3600000 })).toMatchObject({
      label: "the same hours yesterday",
      dates: "Mon, Oct 5",
    });
    expect(p("30d", oct6 - 29, oct6, { today: oct6, oldestDay: oct6 - 395, compare: { mode: "year" } })).toMatchObject({
      dates: "Sep 8, 2025 – Oct 7, 2025",
    });
    expect(p("custom", jan10, jan10 + 12, { today: jan10 + 20, oldestDay: 0 })).toMatchObject({
      label: "the 13 days before",
      dates: "Dec 28, 2025 – Jan 9",
    });
    expect(p("custom", oct6, oct6, { today: oct6 + 2 })).toMatchObject({
      label: "the day before",
      dates: "Mon, Oct 5",
    });
  });

  it.each([
    ["yesterday", "the day before"],
    ["7d", "the 7 days before"],
    ["30d", "the 30 days before"],
    ["12m", "the 12 months before"],
    ["mtd", "the same days last month"],
  ])("labels the previous period for %s", (rangeId, label) => {
    const { from, to } = rangeDays(rangeId, today);
    expect(p(rangeId, from, to, { oldestDay: 0 })?.label).toBe(label);
  });

  it("returns null when comparison is off", () => {
    expect(p("7d", today - 6, today, { compare: { mode: "off" } })).toBeNull();
  });

  it("gives null for realtime and note", () => {
    expect(p("realtime", today, today)).toBeNull();
    expect(p("note", today - 3, today + 3)).toBeNull();
  });
});

describe("comparison URL contract", () => {
  it.each(compareUrls)("$search", ({ search, compare, param }) => {
    const parsed = readCompare(search);
    expect(parsed).toEqual(compare);
    if (param !== "skip") expect(compareParam(parsed)).toBe(param);
  });
});

describe("hourTotals", () => {
  const rows = [
    { hour: 9, views: 5, sessions: 3, visitors: 2, bounces: 1 },
    { hour: 11, views: 1, sessions: 1, visitors: 1, bounces: 0 },
    { hour: 20, views: 100, sessions: 100, visitors: 100, bounces: 0 },
  ];
  it("sums only the window and treats missing hours as zero", () => {
    expect(hourTotals(rows, 8, 12).total).toEqual({ views: 6, sessions: 4, visitors: 3, bounces: 1 });
    expect(hourTotals(rows, 12, 15).total).toEqual({ views: 0, sessions: 0, visitors: 0, bounces: 0 });
  });
  it("leaves out fields the rows do not have", () => {
    const partial = [{ hour: 9, views: 5, sessions: 3, visitors: 2 }] as never;
    expect(hourTotals(partial, 8, 12).total).toEqual({ views: 5, sessions: 3, visitors: 2 });
  });
});
