import { describe, expect, it } from "vitest";
import { dayOfIso, rangeDays, type SiteTimeZone, type ZoneOffset } from "./shared.ts";
import {
  dayHours,
  dayStartMs,
  filteredHoursToUtc,
  localHourDate,
  localHourLabel,
  offsetMinutesAt,
  siteDay,
  siteToday,
  UTC_SITE_ZONE,
} from "./site-zone.ts";
import { zoneOffsets } from "./zone-offsets.ts";

const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const day = (iso: string) => dayOfIso(iso) as number;

// Agreement 7: Pacific/Auckland table for December 2026 (UTC+13 = +780, then +720 from April 2027).
const AUCKLAND_OFFSETS: ZoneOffset[] = [
  { from: 1790431200, minutes: 780 },
  { from: 1806760800, minutes: 720 },
];
const AUCKLAND_ZONE: SiteTimeZone = {
  zone: "Pacific/Auckland",
  offsets: AUCKLAND_OFFSETS,
  setAt: 1796000000000,
  since: day("2026-12-01"),
};

const LA_WINTER_OFFSETS: ZoneOffset[] = [{ from: 0, minutes: -480 }];
const LA_WINTER_ZONE: SiteTimeZone = {
  zone: "America/Los_Angeles",
  offsets: LA_WINTER_OFFSETS,
  setAt: 1796000000000,
  since: null,
};

const LA_2026_OFFSETS: ZoneOffset[] = zoneOffsets("America/Los_Angeles", Date.UTC(2026, 0, 1));
const INDIA_OFFSETS: ZoneOffset[] = [{ from: 0, minutes: 330 }];

describe("offsetMinutesAt", () => {
  it("handles empty tables, before first entry, exact boundary, and later entries", () => {
    expect(offsetMinutesAt([], Date.UTC(2026, 11, 6))).toBe(0);
    expect(offsetMinutesAt(AUCKLAND_OFFSETS, 1790431200 * 1000 - 1)).toBe(780);
    expect(offsetMinutesAt(AUCKLAND_OFFSETS, 1790431200 * 1000)).toBe(780);
    expect(offsetMinutesAt(AUCKLAND_OFFSETS, 1806760800 * 1000 - 1)).toBe(780);
    expect(offsetMinutesAt(AUCKLAND_OFFSETS, 1806760800 * 1000)).toBe(720);
  });
});

describe("siteDay, siteToday, dayStartMs, dayHours", () => {
  it("handles UTC+13 (Pacific/Auckland) around local midnight", () => {
    const dec7 = day("2026-12-07"); // 20794
    const midnightUtcMs = Date.UTC(2026, 11, 6, 11, 0, 0); // 2026-12-07 00:00:00 NZDT
    expect(dayStartMs(AUCKLAND_OFFSETS, dec7)).toBe(midnightUtcMs);
    expect(siteDay(AUCKLAND_OFFSETS, midnightUtcMs - 1)).toBe(dec7 - 1);
    expect(siteDay(AUCKLAND_OFFSETS, midnightUtcMs)).toBe(dec7);
    expect(siteToday(AUCKLAND_ZONE, Date.UTC(2026, 11, 6, 15, 0, 40))).toBe(20794);

    const hours = dayHours(AUCKLAND_OFFSETS, dec7);
    expect(hours).toEqual({
      fromHour: midnightUtcMs / HOUR_MS,
      toHour: midnightUtcMs / HOUR_MS + 23,
    });
    expect(hours.toHour - hours.fromHour + 1).toBe(24);
  });

  it("handles UTC-8 (America/Los_Angeles winter) around local midnight", () => {
    const dec6 = day("2026-12-06");
    const midnightUtcMs = Date.UTC(2026, 11, 6, 8, 0, 0); // 2026-12-06 00:00:00 PST
    expect(dayStartMs(LA_WINTER_OFFSETS, dec6)).toBe(midnightUtcMs);
    expect(siteDay(LA_WINTER_OFFSETS, midnightUtcMs - 1)).toBe(dec6 - 1);
    expect(siteDay(LA_WINTER_OFFSETS, midnightUtcMs)).toBe(dec6);
    expect(siteToday(LA_WINTER_ZONE, midnightUtcMs - 1)).toBe(dec6 - 1);
    expect(siteToday(LA_WINTER_ZONE, midnightUtcMs)).toBe(dec6);

    const hours = dayHours(LA_WINTER_OFFSETS, dec6);
    expect(hours).toEqual({
      fromHour: midnightUtcMs / HOUR_MS,
      toHour: midnightUtcMs / HOUR_MS + 23,
    });
  });

  it("handles UTC around midnight", () => {
    const dec6 = day("2026-12-06");
    const midnightUtcMs = dec6 * DAY_MS;
    expect(dayStartMs(UTC_SITE_ZONE.offsets, dec6)).toBe(midnightUtcMs);
    expect(siteDay(UTC_SITE_ZONE.offsets, midnightUtcMs - 1)).toBe(dec6 - 1);
    expect(siteDay(UTC_SITE_ZONE.offsets, midnightUtcMs)).toBe(dec6);
    expect(siteToday(UTC_SITE_ZONE, midnightUtcMs)).toBe(dec6);
    expect(dayHours(UTC_SITE_ZONE.offsets, dec6)).toEqual({
      fromHour: dec6 * 24,
      toHour: dec6 * 24 + 23,
    });
  });

  it("spans 23 hours on spring-forward (America/Los_Angeles 2026-03-08) and 25 hours on fall-back (2026-11-01)", () => {
    const spring = day("2026-03-08");
    const springStart = Date.UTC(2026, 2, 8, 8, 0, 0); // 00:00 PST
    const afterSpringStart = Date.UTC(2026, 2, 9, 7, 0, 0); // 00:00 PDT
    expect(dayStartMs(LA_2026_OFFSETS, spring)).toBe(springStart);
    expect(dayStartMs(LA_2026_OFFSETS, spring + 1)).toBe(afterSpringStart);
    const springHours = dayHours(LA_2026_OFFSETS, spring);
    expect(springHours).toEqual({
      fromHour: springStart / HOUR_MS,
      toHour: afterSpringStart / HOUR_MS - 1,
    });
    expect(springHours.toHour - springHours.fromHour + 1).toBe(23);

    const fall = day("2026-11-01");
    const fallStart = Date.UTC(2026, 10, 1, 7, 0, 0); // 00:00 PDT
    const afterFallStart = Date.UTC(2026, 10, 2, 8, 0, 0); // 00:00 PST
    expect(dayStartMs(LA_2026_OFFSETS, fall)).toBe(fallStart);
    expect(dayStartMs(LA_2026_OFFSETS, fall + 1)).toBe(afterFallStart);
    const fallHours = dayHours(LA_2026_OFFSETS, fall);
    expect(fallHours).toEqual({
      fromHour: fallStart / HOUR_MS,
      toHour: afterFallStart / HOUR_MS - 1,
    });
    expect(fallHours.toHour - fallHours.fromHour + 1).toBe(25);
  });

  it("handles a non-whole-hour offset (+330 minutes)", () => {
    const dec6 = day("2026-12-06");
    const startMs = Date.UTC(2026, 11, 5, 18, 30, 0); // 2026-12-06 00:00 IST
    expect(dayStartMs(INDIA_OFFSETS, dec6)).toBe(startMs);
    expect(siteDay(INDIA_OFFSETS, startMs - 1)).toBe(dec6 - 1);
    expect(siteDay(INDIA_OFFSETS, startMs)).toBe(dec6);
    const hours = dayHours(INDIA_OFFSETS, dec6);
    expect(hours).toEqual({
      fromHour: Date.UTC(2026, 11, 5, 18, 0, 0) / HOUR_MS,
      toHour: Date.UTC(2026, 11, 6, 18, 0, 0) / HOUR_MS,
    });
    expect(hours.toHour - hours.fromHour + 1).toBe(25);
  });
});

describe("localHourLabel and localHourDate", () => {
  it("formats local time and date for UTC+13, UTC-8, UTC, and +330", () => {
    const h = Date.UTC(2026, 11, 6, 11, 0, 0) / HOUR_MS;
    expect(localHourLabel(AUCKLAND_OFFSETS, h)).toBe("00:00");
    expect(localHourDate(AUCKLAND_OFFSETS, h)).toBe("Mon, Dec 7");
    expect(localHourLabel(AUCKLAND_OFFSETS, h - 1)).toBe("23:00");
    expect(localHourDate(AUCKLAND_OFFSETS, h - 1)).toBe("Sun, Dec 6");

    expect(localHourLabel(LA_WINTER_OFFSETS, Date.UTC(2026, 11, 6, 7, 0, 0) / HOUR_MS)).toBe("23:00");
    expect(localHourDate(LA_WINTER_OFFSETS, Date.UTC(2026, 11, 6, 7, 0, 0) / HOUR_MS)).toBe("Sat, Dec 5");
    expect(localHourLabel(LA_WINTER_OFFSETS, Date.UTC(2026, 11, 6, 8, 0, 0) / HOUR_MS)).toBe("00:00");
    expect(localHourDate(LA_WINTER_OFFSETS, Date.UTC(2026, 11, 6, 8, 0, 0) / HOUR_MS)).toBe("Sun, Dec 6");

    expect(localHourLabel(UTC_SITE_ZONE.offsets, Date.UTC(2026, 11, 6, 0, 0, 0) / HOUR_MS)).toBe("00:00");
    expect(localHourDate(UTC_SITE_ZONE.offsets, Date.UTC(2026, 11, 6, 0, 0, 0) / HOUR_MS)).toBe("Sun, Dec 6");

    expect(localHourLabel(INDIA_OFFSETS, Date.UTC(2026, 11, 6, 0, 0, 0) / HOUR_MS)).toBe("05:30");
    expect(localHourDate(INDIA_OFFSETS, Date.UTC(2026, 11, 6, 0, 0, 0) / HOUR_MS)).toBe("Sun, Dec 6");
  });
});

describe("filteredHoursToUtc", () => {
  const row = (hour: number, views: number) => ({
    hour,
    views,
    sessions: views,
    visitors: views,
    bounces: 1,
  });

  it("maps local day offsets to UTC hours, drops other days, and sorts ascending", () => {
    const dec7 = day("2026-12-07");
    const { fromHour } = dayHours(AUCKLAND_OFFSETS, dec7);
    const out = filteredHoursToUtc(
      [row(dec7 * 24 + 5, 10), row((dec7 - 1) * 24 + 23, 99), row(dec7 * 24 + 0, 4), row((dec7 + 1) * 24, 88)],
      dec7,
      AUCKLAND_OFFSETS,
    );
    expect(out).toEqual([
      { hour: fromHour, views: 4, sessions: 4, visitors: 4, bounces: 1 },
      { hour: fromHour + 5, views: 10, sessions: 10, visitors: 10, bounces: 1 },
    ]);
  });

  it("sums rows that clamp onto toHour on a 23-hour day", () => {
    const spring = day("2026-03-08");
    const { fromHour, toHour } = dayHours(LA_2026_OFFSETS, spring);
    expect(toHour - fromHour).toBe(22);
    const out = filteredHoursToUtc([row(spring * 24 + 22, 3), row(spring * 24 + 23, 5)], spring, LA_2026_OFFSETS);
    expect(out).toEqual([{ hour: toHour, views: 8, sessions: 8, visitors: 8, bounces: 2 }]);
  });

  it("maps 24 rows onto the first 24 UTC hours of a 25-hour day", () => {
    const fall = day("2026-11-01");
    const { fromHour, toHour } = dayHours(LA_2026_OFFSETS, fall);
    expect(toHour - fromHour).toBe(24);
    const out = filteredHoursToUtc([row(fall * 24 + 0, 2), row(fall * 24 + 23, 7)], fall, LA_2026_OFFSETS);
    expect(out).toEqual([
      { hour: fromHour, views: 2, sessions: 2, visitors: 2, bounces: 1 },
      { hour: fromHour + 23, views: 7, sessions: 7, visitors: 7, bounces: 1 },
    ]);
  });
});

describe("rangeDays with siteToday near midnight", () => {
  it("computes today, yesterday, 7d, 30d, mtd, 12m, and custom for UTC+13 when already in next month", () => {
    const now = Date.UTC(2026, 10, 30, 12, 0, 0); // 2026-11-30T12:00:00Z = 2026-12-01 01:00 NZDT
    const dec1 = day("2026-12-01");
    const today = siteToday(AUCKLAND_ZONE, now);
    expect(today).toBe(dec1);
    expect(rangeDays("today", today)).toEqual({ from: dec1, to: dec1 });
    expect(rangeDays("yesterday", today)).toEqual({ from: dec1 - 1, to: dec1 - 1 });
    expect(rangeDays("7d", today)).toEqual({ from: dec1 - 6, to: dec1 });
    expect(rangeDays("30d", today)).toEqual({ from: dec1 - 29, to: dec1 });
    expect(rangeDays("mtd", today)).toEqual({ from: dec1, to: dec1 });
    expect(rangeDays("12m", today)).toEqual({ from: dec1 - 364, to: dec1 });
    expect(rangeDays("custom", today, { from: dec1 - 3, to: dec1 })).toEqual({ from: dec1 - 3, to: dec1 });
  });

  it("computes ranges for UTC-8 when still in the previous month", () => {
    const now = Date.UTC(2026, 11, 1, 7, 59, 59); // 2026-12-01T07:59:59Z = 2026-11-30 23:59:59 PST
    const nov30 = day("2026-11-30");
    const nov1 = day("2026-11-01");
    const today = siteToday(LA_WINTER_ZONE, now);
    expect(today).toBe(nov30);
    expect(rangeDays("today", today)).toEqual({ from: nov30, to: nov30 });
    expect(rangeDays("yesterday", today)).toEqual({ from: nov30 - 1, to: nov30 - 1 });
    expect(rangeDays("7d", today)).toEqual({ from: nov30 - 6, to: nov30 });
    expect(rangeDays("30d", today)).toEqual({ from: nov30 - 29, to: nov30 });
    expect(rangeDays("mtd", today)).toEqual({ from: nov1, to: nov30 });
    expect(rangeDays("12m", today)).toEqual({ from: nov30 - 364, to: nov30 });
    expect(rangeDays("custom", today, { from: nov1, to: nov30 })).toEqual({ from: nov1, to: nov30 });
  });
});
