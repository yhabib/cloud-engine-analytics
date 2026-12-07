import { describe, expect, it } from "vitest";
import { fillShare, MAP_VIEWBOX, readoutText } from "./map.ts";
import { VIEWBOX } from "./world.ts";

describe("map", () => {
  it("MAP_VIEWBOX matches world.ts VIEWBOX", () => {
    expect(MAP_VIEWBOX).toBe(VIEWBOX);
  });

  it("fillShare", () => {
    expect(fillShare(0, 50)).toBe(0);
    expect(fillShare(50, 50)).toBe(100);
    expect(fillShare(25, 50)).toBe(60);
    expect(fillShare(1, 1000)).toBeGreaterThanOrEqual(20);
    expect(fillShare(5, 0)).toBe(0);
    expect(fillShare(Number.NaN, 10)).toBe(0);
    expect(fillShare(80, 50)).toBe(100);
  });

  it("readoutText", () => {
    expect(readoutText("Germany", 1)).toBe("Germany: 1 visitor");
    expect(readoutText("Germany", 1234)).toBe("Germany: 1,234 visitors");
    expect(readoutText("Peru", 0)).toBe("Peru: 0 visitors");
  });
});
