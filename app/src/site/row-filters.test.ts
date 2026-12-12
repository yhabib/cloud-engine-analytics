import { describe, expect, it } from "vitest";
import { countryFilter, keyFilter } from "./row-filters.ts";

describe("keyFilter", () => {
  it("makes a one-key filter with the raw key", () => {
    expect(keyFilter("path", "/docs/")).toEqual({ dimension: "path", keys: ["/docs/"] });
    expect(keyFilter("utmSource", "")).toEqual({ dimension: "utmSource", keys: [""] });
  });
});

describe("countryFilter", () => {
  it("lists the zones of the country, busiest first", () => {
    const rows = [{ key: "Europe/Busingen", views: 1, sessions: 1, visitors: 5 }];
    const f = countryFilter("DE", rows);
    expect(f?.dimension).toBe("timeZone");
    expect(f?.keys[0]).toBe("Europe/Busingen");
    expect(f?.keys).toContain("Europe/Berlin");
  });

  it("gives nothing for Unknown or an unknown code", () => {
    expect(countryFilter("", [])).toBeUndefined();
    expect(countryFilter("ZZ", [])).toBeUndefined();
  });
});

describe("countryFilter by source", () => {
  const zones = [{ key: "Europe/Paris", views: 1, sessions: 1, visitors: 1 }];
  it("filters by country with the IP source", () => {
    expect(countryFilter("FR", zones, "ip")).toEqual({ dimension: "country", keys: ["FR"] });
  });
  it("filters by time zones with the time zone source", () => {
    expect(countryFilter("FR", zones, "timeZone")).toEqual({ dimension: "timeZone", keys: ["Europe/Paris"] });
  });
  it("adds nothing for Unknown", () => {
    expect(countryFilter("", zones, "ip")).toBeUndefined();
    expect(countryFilter("", zones, "timeZone")).toBeUndefined();
  });
});
