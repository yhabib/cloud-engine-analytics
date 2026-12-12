import { describe, expect, it } from "vitest";
import type { SiteTimeZone } from "./shared.ts";
import { parseZone, readZone, sameZone, serializeZone, writeZone, zoneCacheKey } from "./zone-cache.ts";

const PARIS: SiteTimeZone = {
  zone: "Europe/Paris",
  offsets: [
    { from: 0, minutes: 60 },
    { from: 1774746000, minutes: 120 },
  ],
  setAt: 1796000000000,
  since: 20700,
};

describe("zone cache", () => {
  it("keeps one key for each canister and site", () => {
    expect(zoneCacheKey(null, "landing")).toBe("analytics.zone.default.landing");
    expect(zoneCacheKey("rrkah-fqaaa-aaaaa-aaaaq-cai", "landing")).toBe(
      "analytics.zone.rrkah-fqaaa-aaaaa-aaaaq-cai.landing",
    );
  });

  it("reads back what it writes", () => {
    expect(parseZone(serializeZone(PARIS))).toEqual(PARIS);
    expect(parseZone(serializeZone({ ...PARIS, setAt: null, since: null }))).toEqual({
      ...PARIS,
      setAt: null,
      since: null,
    });
  });

  it("ignores a value that is not a zone", () => {
    for (const raw of [
      null,
      "",
      "{",
      "null",
      "[]",
      JSON.stringify({ ...PARIS, zone: 1 }),
      JSON.stringify({ ...PARIS, offsets: [] }),
      JSON.stringify({ ...PARIS, offsets: [{ from: "0", minutes: 60 }] }),
      JSON.stringify({ ...PARIS, offsets: [null] }),
      JSON.stringify({ ...PARIS, setAt: "now" }),
      JSON.stringify({ zone: "UTC", offsets: [{ from: 0, minutes: 0 }] }),
    ]) {
      expect(parseZone(raw)).toBeNull();
    }
  });

  it("compares zones by value", () => {
    expect(sameZone(PARIS, structuredClone(PARIS))).toBe(true);
    expect(sameZone(PARIS, { ...PARIS, since: 20701 })).toBe(false);
    expect(sameZone(PARIS, { ...PARIS, offsets: [{ from: 0, minutes: 60 }] })).toBe(false);
  });

  it("works without a storage and with a storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {},
    };
    expect(readZone(null, "k")).toBeNull();
    expect(readZone(broken, "k")).toBeNull();
    expect(() => writeZone(null, "k", PARIS)).not.toThrow();
    expect(() => writeZone(broken, "k", PARIS)).not.toThrow();
  });
});
