import { describe, expect, it } from "vitest";
import type { SiteTimeZone } from "./shared.ts";
import { UTC_SITE_ZONE } from "./site-zone.ts";
import { DEFAULT_ZONE, hourDay, hourLabel, olderDaysNote, ZONES, zoneName, zoneNote } from "./zone.ts";

const H = (iso: string) => Date.parse(iso) / 3600000;
const DEC_1 = Date.UTC(2026, 11, 1) / 86400000;

const auckland = (since: number | null): SiteTimeZone => ({
  zone: "Pacific/Auckland",
  offsets: [
    { from: 1790431200, minutes: 780 },
    { from: 1806760800, minutes: 720 },
  ],
  setAt: null,
  since,
});

describe("zone", () => {
  it("constants", () => {
    expect(ZONES).toEqual(["local", "utc"]);
    expect(DEFAULT_ZONE).toBe("local");
  });

  it("zoneName is the site zone, or UTC", () => {
    expect(zoneName("utc", auckland(null))).toBe("UTC");
    expect(zoneName("local", auckland(null))).toBe("Pacific/Auckland");
    expect(zoneName("local", UTC_SITE_ZONE)).toBe("UTC");
  });

  it("hour labels in the site zone and in UTC", () => {
    const site = auckland(null);
    const h = H("2026-12-06T11:00:00Z");
    expect(hourLabel(h, "local", site)).toBe("00:00");
    expect(hourLabel(h, "utc", site)).toBe("11:00");
    expect(hourLabel(H("2026-12-06T10:00:00Z"), "local", site)).toBe("23:00");
    expect(hourLabel(H("2026-12-06T23:00:00Z"), "utc", site)).toBe("23:00");
  });

  it("hour dates in the site zone and in UTC", () => {
    const site = auckland(null);
    const h = H("2026-12-06T11:00:00Z");
    expect(hourDay(h, "local", site)).toBe("Mon, Dec 7");
    expect(hourDay(h, "utc", site)).toBe("Sun, Dec 6");
  });

  it("zoneNote for a UTC site", () => {
    expect(zoneNote({ kind: "hour", zone: "local" }, UTC_SITE_ZONE)).toBe("Hours and days are in UTC.");
    expect(zoneNote({ kind: "hour", zone: "utc" }, UTC_SITE_ZONE)).toBe("Hours are in UTC. Days are in UTC.");
    expect(zoneNote({ kind: "day", zone: "local" }, UTC_SITE_ZONE)).toBe("Days are in UTC.");
  });

  it("zoneNote for a Pacific/Auckland site", () => {
    const site = auckland(null);
    expect(zoneNote({ kind: "hour", zone: "local" }, site)).toBe("Hours and days are in Pacific/Auckland.");
    expect(zoneNote({ kind: "hour", zone: "utc" }, site)).toBe("Hours are in UTC. Days are in Pacific/Auckland.");
    for (const kind of ["day", "month"]) {
      for (const zone of ZONES) {
        expect(zoneNote({ kind, zone }, site)).toBe("Days are in Pacific/Auckland.");
      }
    }
    for (const zone of ZONES) {
      expect(zoneNote({ kind: "minute", zone }, site)).toBeNull();
    }
  });

  it("olderDaysNote when the range starts before since", () => {
    expect(olderDaysNote(auckland(DEC_1), DEC_1 - 5)).toBe("Days before Dec 1, 2026 are in UTC.");
    expect(olderDaysNote(auckland(DEC_1), DEC_1 - 1)).toBe("Days before Dec 1, 2026 are in UTC.");
  });

  it("olderDaysNote has no line when the range starts inside the zone", () => {
    expect(olderDaysNote(auckland(DEC_1), DEC_1)).toBeNull();
    expect(olderDaysNote(auckland(DEC_1), DEC_1 + 3)).toBeNull();
  });

  it("olderDaysNote has no line with since null, offsets all 0 or no range", () => {
    expect(olderDaysNote(auckland(null), DEC_1 - 5)).toBeNull();
    expect(olderDaysNote({ ...UTC_SITE_ZONE, since: DEC_1 }, DEC_1 - 5)).toBeNull();
    const zero: SiteTimeZone = {
      zone: "Europe/London",
      offsets: [
        { from: 0, minutes: 0 },
        { from: 1000, minutes: 0 },
      ],
      setAt: null,
      since: DEC_1,
    };
    expect(olderDaysNote(zero, DEC_1 - 5)).toBeNull();
    expect(olderDaysNote(auckland(DEC_1), null)).toBeNull();
  });
});
