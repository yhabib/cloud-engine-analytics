import { describe, expect, it } from "vitest";
import {
  barWidth,
  bounceRows,
  deviceName,
  nextTabIndex,
  eventUnit,
  entryRows,
  exitRows,
  grouped,
  isDirect,
  noneLabel,
  eventRate,
  rateOf,
  referrerName,
  rejectedText,
  shares,
  sortBy,
} from "./ledger.ts";

describe("ledger", () => {
  it("shares sum to 100 and ties go first", () => {
    expect(shares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(shares([50, 30, 20])).toEqual([50, 30, 20]);
    expect(shares([0, 0])).toEqual([0, 0]);
    expect(shares([])).toEqual([]);
    expect(shares([2, 1]).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("barWidth is at least 1 and at most 100", () => {
    expect(barWidth(50, 100)).toBe(50);
    expect(barWidth(0, 100)).toBe(1);
    expect(barWidth(5, 0)).toBe(1);
    expect(barWidth(200, 100)).toBe(100);
    expect(barWidth(1, 3)).toBe(33.33);
  });

  it("rateOf", () => {
    expect(rateOf(90, 540)).toBe("17%");
    expect(rateOf(0, 10)).toBe("");
    expect(rateOf(5, 0)).toBe("");
    expect(rateOf(undefined, 10)).toBe("");
  });

  it("eventRate is capped at 100%", () => {
    expect(eventRate(90, 540)).toBe("17%");
    expect(eventRate(10, 10)).toBe("100%");
    expect(eventRate(214, 100)).toBe("100%");
    expect(eventRate(5, 0)).toBe("");
    expect(eventRate(5, undefined)).toBe("");
    expect(eventRate(0, 10)).toBe("");
  });

  it("sortBy is stable and tolerates non lists", () => {
    const rows = [
      { v: 1, n: "a" },
      { v: 2, n: "b" },
      { v: 1, n: "c" },
    ];
    expect(sortBy<{ v: number; n: string }>(rows, (r) => r.v).map((r) => r.n)).toEqual(["b", "a", "c"]);
    expect(sortBy(undefined, () => 0)).toEqual([]);
  });

  it("exit pages sort by exits", () => {
    const rows = [
      { key: "/a", exits: 1 },
      { key: "/b", exits: 5 },
      { key: "/c", exits: 5 },
    ];
    expect(exitRows(rows)).toEqual([
      { key: "/b", value: 5 },
      { key: "/c", value: 5 },
      { key: "/a", value: 1 },
    ]);
  });

  it("entry pages sort by sessions, then by key, and drop pages without sessions", () => {
    const rows = [
      { key: "/b", sessions: 5 },
      { key: "/low", sessions: 1 },
      { key: "/zero", sessions: 0 },
      { key: "/none" },
      { key: "/a", sessions: 5 },
      { key: "/top", sessions: 9 },
    ];
    expect(entryRows(rows)).toEqual([
      { key: "/top", value: 9 },
      { key: "/a", value: 5 },
      { key: "/b", value: 5 },
      { key: "/low", value: 1 },
    ]);
    expect(entryRows("x")).toEqual([]);
    expect(entryRows(undefined)).toEqual([]);
  });

  it("bounce rates skip pages without sessions and sort by sessions", () => {
    const rows = [
      { key: "/a", sessions: 10, bounces: 5 },
      { key: "/b", sessions: 0, bounces: 0 },
      { key: "/c", sessions: 30, bounces: 10 },
    ];
    expect(bounceRows(rows)).toEqual([
      { key: "/c", value: 33 },
      { key: "/a", value: 50 },
    ]);
  });

  it("labels", () => {
    expect(referrerName("")).toBe("Direct");
    expect(referrerName("(none)")).toBe("Direct");
    expect(referrerName("a.example")).toBe("a.example");
    expect(isDirect("x")).toBe(false);
    expect(noneLabel("(none)", "No source")).toBe("No source");
    expect(noneLabel("news", "No source")).toBe("news");
    expect(deviceName("desktop")).toBe("Desktop");
    expect(deviceName("toString")).toBe("toString");
    expect(deviceName("Watch")).toBe("Watch");
    expect(eventUnit(1)).toBe("time");
    expect(eventUnit(2)).toBe("times");
    expect(grouped(1234567)).toBe("1,234,567");
    expect(grouped("x")).toBe("0");
  });

  it("rejectedText", () => {
    expect(rejectedText(0)).toBe("");
    expect(rejectedText(1)).toBe("1 beacon was turned away by the rate limit on these days.");
    expect(rejectedText(1200)).toBe("1,200 beacons were turned away by the rate limit on these days.");
  });
});

describe("nextTabIndex", () => {
  it("wraps arrows and jumps with Home and End", () => {
    expect(nextTabIndex(2, "ArrowRight", 3)).toBe(0);
    expect(nextTabIndex(0, "ArrowLeft", 3)).toBe(2);
    expect(nextTabIndex(1, "Home", 3)).toBe(0);
    expect(nextTabIndex(1, "End", 3)).toBe(2);
    expect(nextTabIndex(1, "a", 3)).toBeNull();
  });
});
