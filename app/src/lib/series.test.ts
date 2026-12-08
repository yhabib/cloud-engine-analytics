import { describe, expect, it } from "vitest";
import { chartMetric, daysOf, kindOf, previousSeriesOf, seriesOf } from "./series.ts";

const DAY = 20000;
const stats = {
  site: "s",
  from: DAY - 6,
  to: DAY,
  total: { views: 3, sessions: 2, visitors: 2, bounces: 0 },
  days: [{ day: DAY, views: 3, sessions: 2, visitors: 2, bounces: 0 }],
} as never;
const base = { range: "7d", from: DAY - 6, to: DAY, day: null, metric: "visitors", stats, hours: null, realtime: null };

describe("kindOf", () => {
  it("is null without a report or days", () => {
    expect(kindOf({ ...base, stats: null }, DAY)).toBeNull();
    expect(kindOf({ ...base, from: null }, DAY)).toBeNull();
  });
  it("follows the range", () => {
    expect(kindOf(base, DAY)).toBe("day");
    expect(kindOf({ ...base, range: "realtime" }, DAY)).toBe("minute");
    expect(kindOf({ ...base, range: "today", from: DAY, to: DAY }, DAY)).toBe("hour");
  });
});

describe("chartMetric", () => {
  it("draws page views in realtime and falls back to visitors for visit-duration on hour bars", () => {
    expect(chartMetric({ metric: "visitors" }, "minute")).toBe("views");
    expect(chartMetric({ metric: "visit-duration" }, "minute")).toBe("views");
    expect(chartMetric({ metric: "visit-duration" }, "hour")).toBe("visitors");
    expect(chartMetric({ metric: "visit-duration" }, "day")).toBe("visit-duration");
    expect(chartMetric({ metric: "visit-duration" }, "month")).toBe("visit-duration");
    expect(chartMetric({ metric: "visitors" }, "day")).toBe("visitors");
  });
});

describe("daysOf", () => {
  it("is set for the note view only", () => {
    expect(daysOf({ range: "note", from: 1, to: 2 })).toEqual({ from: 1, to: 2 });
    expect(daysOf({ range: "7d", from: 1, to: 2 })).toBeUndefined();
  });
});

describe("seriesOf", () => {
  it("has one bucket per day of a day range", () => {
    const list = seriesOf(base, "day", DAY, DAY * 86400000);
    expect(list).toHaveLength(7);
    expect(list[6]?.views).toBe(3);
  });
  it("is empty without a report", () => {
    expect(seriesOf({ ...base, stats: null }, null, DAY, 0)).toEqual([]);
  });
  it("attaches durations to daily buckets", () => {
    const withDurations = {
      ...base,
      stats: { ...(stats as object), durations: [{ day: DAY, seconds: 184 }] } as never,
    };
    const list = seriesOf(withDurations, "day", DAY, DAY * 86400000);
    expect(list[6]).toMatchObject({ seconds: 184, durationSessions: 2 });
    expect(list[5]?.seconds).toBeUndefined();
  });
});

describe("previousSeriesOf", () => {
  const counts = { views: 3, sessions: 2, visitors: 2, bounces: 0 };
  const days = { kind: "days" as const, from: DAY - 13, to: DAY - 7, days: [{ day: DAY - 7, ...counts }] };
  const fromHour = (DAY - 1) * 24;
  const hours = { kind: "hours" as const, fromHour, hours: [{ hour: fromHour + 23, ...counts }] };

  it("fills the previous date span with daily buckets", () => {
    const list = previousSeriesOf(
      { range: "7d", previousRows: { ...days, durations: [{ day: DAY - 7, seconds: 240 }] } },
      "day",
    );
    expect(list).toHaveLength(7);
    expect(list[0]).toMatchObject({ start: days.from, views: 0 });
    expect(list[6]).toMatchObject({ start: days.to, views: 3, seconds: 240, durationSessions: 2 });
  });

  it("aggregates previous days by calendar month for a monthly chart", () => {
    const from = Date.UTC(2025, 0, 1) / 86400000;
    const nextMonth = from + 31;
    const to = from + 119;
    const monthly = {
      ...days,
      from,
      to,
      days: [
        { day: nextMonth, ...counts },
        { day: nextMonth + 1, ...counts },
      ],
    };
    const list = previousSeriesOf({ range: "custom", previousRows: monthly }, "month");
    expect(list).toHaveLength(4);
    expect(list[1]).toMatchObject({ start: nextMonth, views: 6 });
  });

  it("fills all 24 previous hours with none marked as future", () => {
    const list = previousSeriesOf({ range: "today", previousRows: hours }, "hour");
    expect(list).toHaveLength(24);
    expect(list[0]).toMatchObject({ hour: fromHour, views: 0 });
    expect(list[23]).toMatchObject({ hour: fromHour + 23, views: 3 });
    expect(list.every((bucket) => bucket.future === false)).toBe(true);
  });

  it("is empty for realtime, a missing chart, or missing or mismatched rows", () => {
    expect(previousSeriesOf({ range: "realtime", previousRows: hours }, "minute")).toEqual([]);
    expect(previousSeriesOf({ range: "7d", previousRows: days }, null)).toEqual([]);
    expect(previousSeriesOf({ range: "7d", previousRows: null }, "day")).toEqual([]);
    expect(previousSeriesOf({ range: "custom", previousRows: days }, "hour")).toEqual([]);
    expect(previousSeriesOf({ range: "7d", previousRows: hours }, "day")).toEqual([]);
  });
});
