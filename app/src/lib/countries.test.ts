import { describe, expect, it } from "vitest";
import { countries, countryOf, countryPlaces, filterSource, flagOf, topZones, zonesOfCountry } from "./countries.ts";

describe("countries", () => {
  it("countryOf resolves canonical zones", () => {
    expect(countryOf("Europe/Berlin")).toEqual({ code: "DE", name: "Germany" });
    expect(countryOf("America/New_York")?.code).toBe("US");
    expect(countryOf("America/Los_Angeles")?.code).toBe("US");
  });

  it("countryOf resolves legacy links", () => {
    expect(countryOf("Asia/Calcutta")?.code).toBe("IN");
    expect(countryOf("Europe/Kiev")?.code).toBe("UA");
    expect(countryOf("America/Buenos_Aires")?.code).toBe("AR");
    expect(countryOf("Asia/Saigon")?.code).toBe("VN");
  });

  it("countryOf gives null for UTC, empty and unknown zones", () => {
    for (const z of ["UTC", "", "GMT", "Etc/GMT+5", "Mars/Base"]) {
      expect(countryOf(z)).toBeNull();
    }
  });

  it("countries sums, merges unknown and sorts", () => {
    const rows = [
      { key: "America/New_York", views: 5, sessions: 3, visitors: 2 },
      { key: "America/Los_Angeles", views: 4, sessions: 2, visitors: 1 },
      { key: "UTC", views: 1, sessions: 1, visitors: 1 },
      { key: "", views: 2, sessions: 1, visitors: 1 },
      { key: "Europe/Berlin", views: 3, sessions: 1, visitors: 1 },
      { key: "Europe/Paris", views: 3, sessions: 1, visitors: 1 },
    ];
    expect(countries(rows)).toEqual([
      { key: "US", name: "United States", views: 9, sessions: 5, visitors: 3 },
      { key: "FR", name: "France", views: 3, sessions: 1, visitors: 1 },
      { key: "DE", name: "Germany", views: 3, sessions: 1, visitors: 1 },
      { key: "", name: "Unknown", views: 3, sessions: 2, visitors: 2 },
    ]);
    expect(countries([])).toEqual([]);
  });

  it("flagOf maps two ASCII letters to regional indicators", () => {
    expect(flagOf("DE")).toBe("\u{1F1E9}\u{1F1EA}");
    expect(flagOf("us")).toBe("\u{1F1FA}\u{1F1F8}");
    expect(flagOf("")).toBe("");
    expect(flagOf("USA")).toBe("");
    expect(flagOf("1A")).toBe("");
  });
});

describe("zonesOfCountry", () => {
  const row = (key: string, visitors: number) => ({ key, views: 0, sessions: 0, visitors });

  it("lists the zones of a country by name without rows", () => {
    expect(zonesOfCountry("DE", [])).toEqual(["Europe/Berlin", "Europe/Busingen"]);
  });

  it("orders by visitors, then by name", () => {
    expect(zonesOfCountry("DE", [row("Europe/Busingen", 3), row("Europe/Berlin", 1)])).toEqual([
      "Europe/Busingen",
      "Europe/Berlin",
    ]);
    expect(zonesOfCountry("DE", null)).toEqual(["Europe/Berlin", "Europe/Busingen"]);
  });

  it("includes legacy zones", () => {
    expect(zonesOfCountry("IN", [])).toEqual(["Asia/Calcutta", "Asia/Kolkata"]);
  });

  it("gives [] for empty and unknown codes", () => {
    expect(zonesOfCountry("", [])).toEqual([]);
    expect(zonesOfCountry("XX", [])).toEqual([]);
  });

  it("topZones keeps the 64 zones with the most visitors", () => {
    const zones = Array.from({ length: 70 }, (_, i) => `Zone/Z${String(i).padStart(2, "0")}`);
    const rows = zones.map((z, i) => row(z, i));
    const top = topZones(zones, rows);
    expect(top).toHaveLength(64);
    expect(top[0]).toBe("Zone/Z69");
    expect(top).not.toContain("Zone/Z00");
    expect(top).not.toContain("Zone/Z05");
    expect(top).toContain("Zone/Z06");
    expect(topZones(zones, rows, 2)).toEqual(["Zone/Z69", "Zone/Z68"]);
  });
});

describe("countryPlaces", () => {
  const r = (key: string, views: number) => ({
    key,
    views,
    sessions: views,
    visitors: views,
  });
  const zones = [r("Europe/Paris", 5)];

  it("uses the time zones when there are only (none) rows or no rows", () => {
    for (const ip of [[r("(none)", 9)], [], undefined]) {
      const out = countryPlaces({ countries: ip, timeZones: zones });
      expect(out.source).toBe("timeZone");
      expect(out.places.map((p) => p.key)).toEqual(["FR"]);
    }
  });

  it("uses the time zones when the IP rows cover less than half of the visitors", () => {
    const under = { countries: [r("FR", 4)], timeZones: zones, total: { visitors: 9 } };
    expect(countryPlaces(under).source).toBe("timeZone");
    expect(countryPlaces(under).places.map((p) => p.key)).toEqual(["FR"]);
    // The (none) row of the gateway counts as visitors without a country.
    expect(countryPlaces({ countries: [r("FR", 4), r("(none)", 5)], timeZones: zones }).source).toBe("timeZone");
    expect(countryPlaces(under, "ip").source).toBe("ip");
  });

  it("uses the IP rows from half of the visitors on", () => {
    expect(countryPlaces({ countries: [r("FR", 4)], timeZones: zones, total: { visitors: 8 } }).source).toBe("ip");
    expect(countryPlaces({ countries: [r("FR", 4)], timeZones: zones, total: { visitors: 4n } }).source).toBe("ip");
    expect(countryPlaces({ countries: [r("FR", 4)], timeZones: zones, total: null }).source).toBe("ip");
  });

  it("uses the IP rows when they cover most visitors, with an Unknown row", () => {
    const out = countryPlaces({
      countries: [r("(none)", 2), r("FR", 7), r("DE", 3)],
      timeZones: zones,
    });
    expect(out.source).toBe("ip");
    expect(out.places.map((p) => [p.key, p.name, p.views])).toEqual([
      ["FR", "France", 7],
      ["DE", "Germany", 3],
      ["", "Unknown", 2],
    ]);
  });
});

describe("filterSource", () => {
  it("is the source of the active country filter, or none", () => {
    expect(filterSource([])).toBeUndefined();
    expect(filterSource([{ dimension: "device" }])).toBeUndefined();
    expect(filterSource([{ dimension: "timeZone" }])).toBe("timeZone");
    expect(filterSource([{ dimension: "device" }, { dimension: "country" }])).toBe("ip");
    expect(filterSource([{ dimension: "country", keys: ["FR", "(none)"] }])).toBe("ip");
    // Only the visitors with no IP country stay: the time zone list shows them.
    expect(filterSource([{ dimension: "country", keys: ["(none)"] }])).toBeUndefined();
  });

  it("keeps the time zone list when the filtered rows have IP countries for each visitor", () => {
    const row = (key: string) => ({ key, views: 5, sessions: 5, visitors: 5 });
    const stats = { countries: [row("DE")], timeZones: [row("Europe/Berlin")], total: { visitors: 5 } };
    expect(countryPlaces(stats).source).toBe("ip");
    expect(countryPlaces(stats, filterSource([{ dimension: "timeZone" }])).source).toBe("timeZone");
  });
});
