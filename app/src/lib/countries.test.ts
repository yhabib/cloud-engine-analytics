import { describe, expect, it } from "vitest";
import { countries, countryOf, flagOf } from "./countries.ts";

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
