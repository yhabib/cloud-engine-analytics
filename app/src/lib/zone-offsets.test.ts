import { describe, expect, test, vi } from "vitest";
import { FIVE_YEARS_MS, needsRefresh, offsetAt, offsetLabel, TEN_YEARS_MS, zoneOffsets } from "./zone-offsets.ts";

const nowMs = Date.UTC(2026, 0, 15);
const start = nowMs / 1000 - 3600;

describe("zoneOffsets", () => {
  test("UTC", () => {
    expect(zoneOffsets("UTC", nowMs)).toEqual([{ from: start, minutes: 0 }]);
  });
  test("Asia/Kolkata", () => {
    expect(zoneOffsets("Asia/Kolkata", nowMs)).toEqual([{ from: start, minutes: 330 }]);
  });
  test("Europe/Zurich", () => {
    const e = zoneOffsets("Europe/Zurich", nowMs);
    expect(e[0]).toEqual({ from: start, minutes: 60 });
    expect(e[1]).toEqual({
      from: Date.UTC(2026, 2, 29, 1) / 1000,
      minutes: 120,
    });
    expect(e[2]).toEqual({
      from: Date.UTC(2026, 9, 25, 1) / 1000,
      minutes: 60,
    });
    expect(e).toHaveLength(21);
    e.forEach((x, i) => {
      expect(x.minutes).toBe(i % 2 === 0 ? 60 : 120);
    });
    expect(e[e.length - 1]!.from).toBeLessThan(start + TEN_YEARS_MS / 1000);
  });
  test("Australia/Lord_Howe", () => {
    const e = zoneOffsets("Australia/Lord_Howe", nowMs);
    expect(e[0]!.minutes).toBe(660);
    expect(e[1]).toEqual({
      from: Date.UTC(2026, 3, 4, 15) / 1000,
      minutes: 630,
    });
    expect(e[2]).toEqual({
      from: Date.UTC(2026, 9, 3, 15, 30) / 1000,
      minutes: 660,
    });
  });
  test("unknown zone throws", () => {
    expect(() => zoneOffsets("Mars/Base", nowMs)).toThrow(RangeError);
    expect(() => offsetAt("Mars/Base", nowMs)).toThrow(RangeError);
  });
  test("caps at 48 entries", () => {
    // A fake zone whose offset flips every 10 days: far more than 48 changes in 10 years.
    const Real = Intl.DateTimeFormat;
    class Fake {
      formatToParts(ms: number) {
        const m = Math.floor(ms / 864_000_000) % 2 === 0 ? 60 : 120;
        const d = new Date(ms + m * 60000);
        const part = (type: string, v: number) => ({ type, value: String(v) });
        return [
          part("year", d.getUTCFullYear()),
          part("month", d.getUTCMonth() + 1),
          part("day", d.getUTCDate()),
          part("hour", d.getUTCHours()),
          part("minute", d.getUTCMinutes()),
          part("second", d.getUTCSeconds()),
        ];
      }
    }
    vi.stubGlobal("Intl", { ...Intl, DateTimeFormat: Fake });
    try {
      const e = zoneOffsets("Fake/Flip", nowMs);
      expect(e).toHaveLength(48);
    } finally {
      vi.unstubAllGlobals();
      expect(Intl.DateTimeFormat).toBe(Real);
    }
  });
  test("ascending, no equal neighbours", () => {
    const e = zoneOffsets("America/New_York", nowMs);
    for (let i = 1; i < e.length; i++) {
      expect(e[i]!.from).toBeGreaterThan(e[i - 1]!.from);
      expect(e[i]!.minutes).not.toBe(e[i - 1]!.minutes);
    }
  });
});

describe("offsetLabel", () => {
  test("formats", () => {
    expect(offsetLabel(0)).toBe("UTC+00:00");
    expect(offsetLabel(330)).toBe("UTC+05:30");
    expect(offsetLabel(-210)).toBe("UTC-03:30");
    expect(offsetLabel(345)).toBe("UTC+05:45");
  });
});

describe("needsRefresh", () => {
  test("limit and null", () => {
    expect(needsRefresh(null, nowMs)).toBe(false);
    const edge = nowMs + FIVE_YEARS_MS - TEN_YEARS_MS;
    expect(needsRefresh(edge, nowMs)).toBe(false);
    expect(needsRefresh(edge - 1, nowMs)).toBe(true);
    expect(needsRefresh(nowMs, nowMs)).toBe(false);
  });
});
