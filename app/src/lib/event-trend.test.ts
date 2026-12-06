import { describe, expect, it } from "vitest";
import { eventTrend } from "./event-trend.ts";

describe("eventTrend", () => {
  it("returns one entry per day from from to to inclusive, filling missing days with zeros", () => {
    const rows = [
      { day: 102, name: "signup", count: 5, visitors: 4 },
      { day: 100, name: "signup", count: 2, visitors: 2 },
    ];
    expect(eventTrend(rows, "signup", 100, 103)).toEqual([
      { day: 100, count: 2, visitors: 2 },
      { day: 101, count: 0, visitors: 0 },
      { day: 102, count: 5, visitors: 4 },
      { day: 103, count: 0, visitors: 0 },
    ]);
  });

  it("ignores rows of other names and rows outside the range", () => {
    const rows = [
      { day: 99, name: "signup", count: 10, visitors: 8 },
      { day: 100, name: "download", count: 7, visitors: 6 },
      { day: 101, name: "signup", count: 3, visitors: 2 },
      { day: 103, name: "signup", count: 9, visitors: 7 },
    ];
    expect(eventTrend(rows, "signup", 100, 102)).toEqual([
      { day: 100, count: 0, visitors: 0 },
      { day: 101, count: 3, visitors: 2 },
      { day: 102, count: 0, visitors: 0 },
    ]);
  });

  it("handles non-array input by returning zeroed days", () => {
    expect(eventTrend(null, "signup", 10, 11)).toEqual([
      { day: 10, count: 0, visitors: 0 },
      { day: 11, count: 0, visitors: 0 },
    ]);
    expect(eventTrend(undefined, "signup", 10, 10)).toEqual([{ day: 10, count: 0, visitors: 0 }]);
    expect(eventTrend("not-an-array", "signup", 10, 10)).toEqual([{ day: 10, count: 0, visitors: 0 }]);
  });

  it("reads non-numeric counts and visitors as 0", () => {
    const rows = [
      { day: 10, name: "signup", count: "bad", visitors: undefined },
      { day: 11, name: "signup", count: Number.NaN, visitors: "nope" },
      { day: 12, name: "signup", count: Number.POSITIVE_INFINITY, visitors: null },
    ];
    expect(eventTrend(rows, "signup", 10, 12)).toEqual([
      { day: 10, count: 0, visitors: 0 },
      { day: 11, count: 0, visitors: 0 },
      { day: 12, count: 0, visitors: 0 },
    ]);
  });

  it("sums several rows for the same day and name", () => {
    const rows = [
      { day: 50, name: "signup", count: 4, visitors: 3 },
      { day: 50, name: "signup", count: 6, visitors: 5 },
      { day: 50, name: "download", count: 9, visitors: 9 },
    ];
    expect(eventTrend(rows, "signup", 50, 51)).toEqual([
      { day: 50, count: 10, visitors: 8 },
      { day: 51, count: 0, visitors: 0 },
    ]);
  });

  it("supports a range of one day", () => {
    const rows = [{ day: 200, name: "signup", count: 8, visitors: 6 }];
    expect(eventTrend(rows, "signup", 200, 200)).toEqual([{ day: 200, count: 8, visitors: 6 }]);
  });
});
