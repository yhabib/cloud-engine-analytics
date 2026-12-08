import { describe, expect, test } from "vitest";
import { browserZone, searchZones, zoneNames } from "./zone-names.ts";

describe("zoneNames", () => {
  test("has UTC once, first, and Europe/Zurich", () => {
    const n = zoneNames();
    expect(n.filter((x) => x === "UTC")).toHaveLength(1);
    expect(n[0]).toBe("UTC");
    expect(n).toContain("Europe/Zurich");
    expect(n.slice(1)).toEqual([...n.slice(1)].sort());
  });
});

describe("searchZones", () => {
  const n = zoneNames();
  test("matches", () => {
    expect(searchZones(n, "new york")).toContain("America/New_York");
    expect(searchZones(n, "zurich")).toContain("Europe/Zurich");
    expect(searchZones(n, "EUROPE/zur")).toEqual(["Europe/Zurich"]);
    expect(searchZones(n, "")).toEqual(n);
  });
});

describe("browserZone", () => {
  test("is a known name", () => {
    expect(zoneNames()).toContain(browserZone());
  });
});
