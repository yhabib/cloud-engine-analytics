import { describe, expect, it } from "vitest";
import type { DayRow } from "./shared.ts";
import {
  findSpikes,
  median,
  SPIKE_FACTOR,
  SPIKE_METRICS,
  SPIKE_MIN_GAIN,
  SPIKE_MIN_SAMPLES,
  topOfDay,
  weekdayOf,
} from "./spikes.ts";

const row = (day: number, visitors: number, extra: Partial<DayRow> = {}): DayRow => ({
  day,
  views: 0,
  sessions: 0,
  visitors,
  bounces: 0,
  ...extra,
});
// days 7, 14, 21, 28 share a weekday with day 0 (+7k)
const week = (vals: number[]) => vals.map((v, i) => row(7 * (i + 1), v));

describe("spikes", () => {
  it("constants", () => {
    expect(SPIKE_FACTOR).toBe(2);
    expect(SPIKE_MIN_GAIN).toBe(5);
    expect(SPIKE_MIN_SAMPLES).toBe(3);
    expect(SPIKE_METRICS).toEqual(["visitors", "views", "sessions"]);
  });

  it("weekdayOf", () => {
    expect(weekdayOf(0)).toBe(4);
    expect(weekdayOf(3)).toBe(0);
    expect(weekdayOf(20000)).toBe(new Date(20000 * 86400000).getUTCDay());
    const w = weekdayOf(-5);
    expect(w).toBeGreaterThanOrEqual(0);
    expect(w).toBeLessThanOrEqual(6);
    expect(w).toBe(new Date(-5 * 86400000).getUTCDay());
  });

  it("median", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    const a = [5, 1, 3];
    median(a);
    expect(a).toEqual([5, 1, 3]);
  });

  it("findSpikes: basic spike", () => {
    const b = week([30, 10, 10, 10, 10]);
    const r = findSpikes(b, [7], "visitors");
    expect(r.get(7)).toEqual({ value: 30, median: 10 });
    expect(r.size).toBe(1);
  });

  it("findSpikes: exactly 2x with gain >= 5", () => {
    expect(findSpikes(week([20, 10, 10, 10]), [7], "visitors").has(7)).toBe(true);
  });

  it("findSpikes: gain under 5", () => {
    expect(findSpikes(week([3, 1, 1, 1]), [7], "visitors").size).toBe(0);
  });

  it("findSpikes: too few samples", () => {
    expect(findSpikes(week([30, 10, 10]), [7], "visitors").size).toBe(0);
  });

  it("findSpikes: other weekdays ignored", () => {
    const b = [row(7, 30), row(14, 10), row(21, 10), row(8, 10), row(9, 10), row(10, 10)];
    expect(findSpikes(b, [7], "visitors").size).toBe(0);
  });

  it("findSpikes: judged day is not its own sample", () => {
    // without the day itself only 2 samples remain
    expect(findSpikes(week([30, 10, 10]), [7], "visitors").size).toBe(0);
    // a huge day does not shift the median of the others
    expect(findSpikes(week([100, 10, 10, 10]), [7], "visitors").get(7)?.median).toBe(10);
  });

  it("findSpikes: day missing from baseline", () => {
    expect(findSpikes(week([10, 10, 10, 10]), [35], "visitors").size).toBe(0);
  });

  it("findSpikes: metric fields", () => {
    const b = [7, 14, 21, 28].map((d, i) => row(d, 0, { views: i === 0 ? 40 : 10, sessions: 0 }));
    expect(findSpikes(b, [7], "views").has(7)).toBe(true);
    expect(findSpikes(b, [7], "sessions").size).toBe(0);
    expect(findSpikes(b, [7], "visitors").size).toBe(0);
    const s = [7, 14, 21, 28].map((d, i) => row(d, 0, { sessions: i === 0 ? 40 : 10 }));
    expect(findSpikes(s, [7], "sessions").has(7)).toBe(true);
  });

  it("findSpikes: unsupported metrics and bad inputs", () => {
    const b = week([30, 10, 10, 10]);
    expect(findSpikes(b, [7], "bounce-rate").size).toBe(0);
    expect(findSpikes(b, [7], "views-per-session").size).toBe(0);
    expect(findSpikes(null, [7], "visitors")).toBeInstanceOf(Map);
    expect(findSpikes(null, [7], "visitors").size).toBe(0);
    expect(findSpikes(b, "x" as unknown as number[], "visitors").size).toBe(0);
    expect(findSpikes({} as unknown as DayRow[], {} as unknown as number[], "visitors").size).toBe(0);
  });

  it("topOfDay", () => {
    const ref = (key: string, visitors: number) => ({ key, views: 0, sessions: 0, visitors });
    expect(topOfDay({ referrers: [ref("a", 1), ref("b", 5)], paths: [ref("/x", 2), ref("/y", 1)] })).toEqual({
      source: "b",
      page: "/x",
    });
    expect(topOfDay({ referrers: [ref("a", 3), ref("b", 3)], paths: [ref("/x", 3), ref("/y", 3)] })).toEqual({
      source: "a",
      page: "/x",
    });
    expect(topOfDay({ referrers: [ref("", 4), ref("a", 1)] }).source).toBe("Direct");
    expect(topOfDay({ referrers: [ref("(none)", 4)] }).source).toBe("Direct");
    expect(topOfDay({ referrers: [], paths: [] })).toEqual({ source: null, page: null });
    expect(topOfDay({})).toEqual({ source: null, page: null });
    expect(topOfDay(undefined)).toEqual({ source: null, page: null });
    expect(topOfDay(null)).toEqual({ source: null, page: null });
  });
});
