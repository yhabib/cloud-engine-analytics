import { describe, expect, it } from "vitest";
import { keepsRecut, wantsRecut } from "./recut.ts";
import type { SiteTimeZone } from "./shared.ts";

const TODAY = 20000;
const zone = (since: number | null, minutes = 780): SiteTimeZone => ({
  zone: "Pacific/Auckland",
  offsets: [{ from: 0, minutes }],
  setAt: null,
  since,
});

describe("wantsRecut", () => {
  it("is true before since and inside the raw hits", () => {
    expect(wantsRecut(zone(TODAY - 3), TODAY - 6, TODAY)).toBe(true);
  });
  it("is false when from == since or later", () => {
    expect(wantsRecut(zone(TODAY - 3), TODAY - 3, TODAY)).toBe(false);
    expect(wantsRecut(zone(TODAY - 3), TODAY - 2, TODAY)).toBe(false);
  });
  it("accepts from == today - 89 and refuses today - 90", () => {
    expect(wantsRecut(zone(TODAY - 3), TODAY - 89, TODAY)).toBe(true);
    expect(wantsRecut(zone(TODAY - 3), TODAY - 90, TODAY)).toBe(false);
  });
  it("is false without since or with zero offsets", () => {
    expect(wantsRecut(zone(null), TODAY - 6, TODAY)).toBe(false);
    expect(wantsRecut(zone(TODAY - 3, 0), TODAY - 6, TODAY)).toBe(false);
    expect(wantsRecut({ ...zone(TODAY - 3), offsets: [] }, TODAY - 6, TODAY)).toBe(false);
  });
});

describe("keepsRecut", () => {
  it("is false when firstDay is null", () => {
    expect(keepsRecut(10, null)).toBe(false);
  });
  it("is true when from >= firstDay", () => {
    expect(keepsRecut(10, 10)).toBe(true);
    expect(keepsRecut(11, 10)).toBe(true);
  });
  it("is false when from == firstDay - 1", () => {
    expect(keepsRecut(9, 10)).toBe(false);
  });
});
