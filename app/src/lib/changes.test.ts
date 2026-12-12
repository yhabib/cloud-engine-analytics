import { describe, expect, it } from "vitest";
import { type ChangeStats, describeChange, hourTotals, previousPeriod } from "./changes.ts";
import { dayHours } from "./site-zone.ts";
import { zoneOffsets } from "./zone-offsets.ts";

const row = (key: string, visitors: number, views = visitors, sessions = visitors) => ({
  key,
  visitors,
  views,
  sessions,
});
const mk = (visitors: number, extra: Partial<ChangeStats> = {}): ChangeStats => ({
  total: { visitors, views: visitors * 2, sessions: visitors, bounces: 0 },
  paths: [],
  referrers: [],
  utmSources: [],
  devices: [],
  browsers: [],
  oses: [],
  timeZones: [],
  ...extra,
});
const run = (stats: ChangeStats | null, previous: ChangeStats | null, metric = "visitors", rangeId = "7d") =>
  describeChange({ stats, previous, metric, rangeId });

describe("describeChange", () => {
  it("example sentence parts", () => {
    const stats = mk(138, { referrers: [row("x.com", 250)], paths: [row("/blog/launch", 90), row("/", 40)] });
    const prev = mk(100, { referrers: [row("x.com", 40)], paths: [row("/blog/launch", 60), row("/", 40)] });
    expect(run(stats, prev)).toEqual({
      metric: "visitors",
      name: "Visitors",
      pct: 38,
      direction: "up",
      lead: "Visitors are up 38%.",
      contributors: [
        { label: "x.com", delta: 210, amount: "+210 visitors" },
        { label: "/blog/launch", delta: 30, amount: "+30 visitors" },
      ],
    });
  });

  it("down case uses the minus sign", () => {
    const out = run(mk(50, { paths: [row("/a", 10)] }), mk(100, { paths: [row("/a", 60)] }));
    expect(out).toEqual({
      metric: "visitors",
      name: "Visitors",
      pct: -50,
      direction: "down",
      lead: "Visitors are down 50%.",
      contributors: [{ label: "/a", delta: -50, amount: "−50 visitors" }],
    });
  });

  it("about the same", () => {
    const previous = mk(1003, { paths: [row("/a", 3)] });
    expect(run(mk(1000), previous)).toEqual({
      metric: "visitors",
      name: "Visitors",
      pct: 0,
      direction: "same",
      lead: "Visitors are about the same as in the previous period.",
      contributors: [],
    });
  });

  it("empty cases return null", () => {
    expect(run(mk(5), mk(3), "visitors", "realtime")).toBeNull();
    expect(run(mk(5), null)).toBeNull();
    expect(run(null, mk(3))).toBeNull();
    expect(run(mk(5), mk(0))).toBeNull();
  });

  it("ratio metrics fall back to visitors; views and sessions units", () => {
    expect(run(mk(150), mk(100), "bounce-rate")?.lead).toBe("Visitors are up 50%.");
    expect(run(mk(150), mk(100), "nope")?.lead).toBe("Visitors are up 50%.");
    expect(run(mk(150), mk(100), "views")?.lead).toBe("Page views are up 50%.");
    expect(run(mk(150), mk(100), "sessions")?.lead).toBe("Sessions are up 50%.");
  });

  it("one contributor and none", () => {
    expect(run(mk(150, { referrers: [row("x.com", 50)] }), mk(100))?.contributors).toEqual([
      { label: "x.com", delta: 50, amount: "+50 visitors" },
    ]);
    expect(run(mk(150), mk(100))?.contributors).toEqual([]);
    expect(run(mk(150, { paths: [row("/a", 1)] }), mk(100, { paths: [row("/a", 9)] }))?.contributors).toEqual([]);
  });

  it("labels: Direct, no-campaign skipped, devices, country", () => {
    const stats = mk(200, {
      referrers: [row("", 80)],
      utmSources: [row("(none)", 99)],
      timeZones: [row("Europe/Paris", 70)],
    });
    const out = run(stats, mk(100));
    expect(out?.contributors).toEqual([
      { label: "Direct", delta: 80, amount: "+80 visitors" },
      { label: "France", delta: 70, amount: "+70 visitors" },
    ]);
    expect(run(mk(200, { devices: [row("mobile", 60)] }), mk(100))?.contributors).toEqual([
      { label: "Mobile", delta: 60, amount: "+60 visitors" },
    ]);
    expect(run(mk(200, { devices: [row("constructor", 60)] }), mk(100))?.contributors).toEqual([
      { label: "constructor", delta: 60, amount: "+60 visitors" },
    ]);
  });

  it("country lines follow the IP source of the current stats", () => {
    const stats = mk(200, { countries: [row("DE", 60)], timeZones: [row("Europe/Paris", 90)] });
    const previous = mk(100, { countries: [], timeZones: [row("Europe/Paris", 10)] });
    expect(run(stats, previous)?.contributors).toEqual([{ label: "Germany", delta: 60, amount: "+60 visitors" }]);
    const none = mk(200, { countries: [row("(none)", 50)], timeZones: [row("Europe/Paris", 90)] });
    expect(run(none, mk(100))?.contributors).toEqual([{ label: "France", delta: 90, amount: "+90 visitors" }]);
  });

  it("rows only in one period", () => {
    expect(run(mk(100, { paths: [row("/new", 30)] }), mk(50, { paths: [row("/gone", 5)] }))?.contributors).toEqual([
      { label: "/new", delta: 30, amount: "+30 visitors" },
    ]);
    expect(run(mk(50, { paths: [row("/new", 5)] }), mk(100, { paths: [row("/gone", 30)] }))?.contributors).toEqual([
      { label: "/gone", delta: -30, amount: "−30 visitors" },
    ]);
  });

  it("tie order: dimension order, then list order", () => {
    const stats = mk(200, {
      paths: [row("/p", 10)],
      browsers: [row("Firefox", 10)],
      referrers: [row("a.com", 10), row("b.com", 10)],
    });
    expect(run(stats, mk(100))?.contributors.map((c) => c.label)).toEqual(["a.com", "/p"]);

    const previous = mk(200, { paths: [row("/gone-first", 10), row("/gone-second", 10), row("/still-here", 20)] });
    const current = mk(100, { paths: [row("/still-here", 10)] });
    expect(run(current, previous)?.contributors).toEqual([
      { label: "/still-here", delta: -10, amount: "−10 visitors" },
    ]);
    expect(run(mk(100, { paths: [row("/still-here", 20)] }), previous)?.contributors).toEqual([
      { label: "/gone-first", delta: -10, amount: "−10 visitors" },
    ]);
  });

  it("singular unit and grouping", () => {
    expect(run(mk(101, { paths: [row("/a", 1)] }), mk(100))?.contributors[0]?.amount).toBe("+1 visitor");
    expect(run(mk(12600), mk(1000))?.lead).toBe("Visitors are up 1,160%.");
  });

  it("returns raw label strings without HTML markup", () => {
    const out = run(mk(150, { referrers: [row("<img src=x onerror=alert(1)>", 50)] }), mk(100));
    expect(out?.contributors[0]?.label).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("previousPeriod", () => {
  const DAY = 86400000;
  const d = (y: number, m: number, day: number) => Date.UTC(y, m - 1, day) / DAY;
  const today = 20500;
  const oldestDay = today - 395;
  const base = { today, oldestDay, nowMs: today * DAY + 9.5 * 3600000 };
  const p = (rangeId: string, from: number, to: number, extra: Partial<typeof base> = {}) =>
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
    expect(p("today", today, today)).toEqual(hours);
    expect(p("custom", today, today)).toEqual(hours);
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
    ).toEqual({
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
    ).toEqual({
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
    ).toEqual({
      kind: "hours",
      fromHour: mar9Hours.fromHour,
      toHour: mar9Hours.fromHour + 22,
      prevDay: mar9 - 1,
      prevFromHour: mar8Hours.fromHour,
      prevToHour: mar8Hours.toHour,
    });
  });

  it("month to date uses the first days of the previous month", () => {
    expect(p("mtd", d(2026, 3, 1), d(2026, 3, 10), { oldestDay: 0 })).toEqual({
      kind: "days",
      from: d(2026, 2, 1),
      to: d(2026, 2, 10),
    });
    expect(p("mtd", d(2026, 1, 1), d(2026, 1, 10), { oldestDay: 0 })).toEqual({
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
    expect(p("custom", from, from + span - 1)).toEqual({ kind: "days", from: oldestDay, to: from - 1 });
    expect(p("custom", from - 1, from + span - 2)).toBeNull();
  });

  it("uses the span before from for other ranges", () => {
    expect(p("7d", today - 6, today)).toEqual({ kind: "days", from: today - 13, to: today - 7 });
    expect(p("30d", today - 29, today)).toEqual({ kind: "days", from: today - 59, to: today - 30 });
    expect(p("yesterday", today - 1, today - 1)).toEqual({ kind: "days", from: today - 2, to: today - 2 });
  });

  it("gives null for realtime and note", () => {
    expect(p("realtime", today, today)).toBeNull();
    expect(p("note", today - 3, today + 3)).toBeNull();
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
  it("feeds describeChange with a lead and no contributors", () => {
    const cur = hourTotals(rows, 8, 12);
    const prev = hourTotals([{ hour: 1, views: 2, sessions: 2, visitors: 2, bounces: 0 }], 0, 5);
    const out = describeChange({ stats: cur, previous: prev, metric: "visitors", rangeId: "today" });
    expect(out?.pct).toBe(50);
    expect(out?.contributors).toEqual([]);
    const noViews = hourTotals([{ hour: 9, visitors: 2 }] as never, 8, 12);
    expect(describeChange({ stats: cur, previous: noViews, metric: "views", rangeId: "today" })).toBeNull();
  });
});
