import { describe, expect, it } from "vitest";
import { chartMetric, daysOf, kindOf, seriesOf } from "./series.ts";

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
  it("draws page views in realtime", () => {
    expect(chartMetric({ metric: "visitors" }, "minute")).toBe("views");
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
});
