import { describe, expect, it } from "vitest";
import { DEFAULT_ZONE, hourDay, hourLabel, ZONES, zoneName, zoneNote } from "./zone.ts";

const H = (iso: string) => Date.parse(iso) / 3600000;
const tz = (timeZone: string) => ({ timeZone });

describe("zone", () => {
  it("constants", () => {
    expect(ZONES).toEqual(["local", "utc"]);
    expect(DEFAULT_ZONE).toBe("local");
  });

  it("hourLabel in several zones", () => {
    const h = H("2026-03-03T10:00:00Z");
    expect(hourLabel(h, "utc")).toBe("10:00");
    expect(hourLabel(h, "utc", tz("Asia/Tokyo"))).toBe("10:00");
    expect(hourLabel(h, "local", tz("Europe/Berlin"))).toBe("11:00");
    expect(hourLabel(h, "local", tz("America/New_York"))).toBe("05:00");
    expect(hourLabel(h, "local", tz("Asia/Kolkata"))).toBe("15:30");
  });

  it("hourLabel shows midnight as 00:00", () => {
    expect(hourLabel(H("2026-03-03T00:00:00Z"), "utc")).toBe("00:00");
    expect(hourLabel(H("2026-03-03T23:00:00Z"), "local", tz("Europe/Berlin"))).toBe("00:00");
  });

  it("hourDay crosses the date", () => {
    const h = H("2026-03-03T02:00:00Z");
    expect(hourDay(h, "local", tz("America/Los_Angeles"))).toBe("Mon, Mar 2");
    expect(hourDay(h, "utc")).toBe("Tue, Mar 3");
  });

  it("daylight saving", () => {
    expect(hourLabel(H("2026-03-29T01:00:00Z"), "local", tz("Europe/Berlin"))).toBe("03:00");
    expect(hourLabel(H("2026-03-28T23:00:00Z"), "local", tz("Europe/Berlin"))).toBe("00:00");
  });

  it("zoneName", () => {
    expect(zoneName("utc")).toBe("UTC");
    expect(zoneName("local", tz("Europe/Berlin"))).toBe("Europe/Berlin");
    const n = zoneName("local");
    expect(typeof n).toBe("string");
    expect(n.length).toBeGreaterThan(0);
  });

  it("zoneNote", () => {
    const o = tz("Europe/Berlin");
    expect(zoneNote({ kind: "hour", zone: "local" }, o)).toBe(
      "Hours are in your time zone (Europe/Berlin). Totals and lists count the whole UTC day.",
    );
    expect(zoneNote({ kind: "hour", zone: "utc" }, o)).toBe(
      "Hours are in UTC. Totals and lists count the whole UTC day.",
    );
    for (const kind of ["day", "month"]) {
      for (const zone of ZONES) {
        expect(zoneNote({ kind, zone }, o)).toBe("Days are UTC days, from 00:00 to 24:00 UTC.");
      }
    }
    for (const zone of ZONES) {
      expect(zoneNote({ kind: "minute", zone }, o)).toBeNull();
    }
  });
});
