import { describe, expect, test, vi } from "vitest";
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
  test("returns the browser's listed zone", () => {
    const options = Intl.DateTimeFormat("en-US", { timeZone: "Europe/Zurich" }).resolvedOptions();
    using resolvedOptions = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue(options);
    expect(browserZone()).toBe("Europe/Zurich");
    expect(zoneNames()).toContain(browserZone());
    expect(resolvedOptions).toHaveBeenCalled();
  });

  test("falls back to UTC when the browser gives an empty zone", () => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    using resolvedOptions = vi
      .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...options, timeZone: "" });
    expect(browserZone()).toBe("UTC");
    expect(resolvedOptions).toHaveBeenCalled();
  });

  test("falls back to UTC when resolving the browser's zone throws", () => {
    using resolvedOptions = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(() => {
      throw new RangeError("No time zone available");
    });
    expect(browserZone()).toBe("UTC");
    expect(resolvedOptions).toHaveBeenCalled();
  });
});
