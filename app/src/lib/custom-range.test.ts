import { describe, expect, it } from "vitest";
import { checkRange } from "./custom-range.ts";

const limits = { min: "2025-01-01", max: "2026-02-01" };

describe("checkRange", () => {
  it("accepts a range inside the limits", () => {
    expect(checkRange("2025-05-01", "2025-05-31", limits)).toBeNull();
    expect(checkRange("2025-01-01", "2026-02-01", limits)).toBeNull();
    expect(checkRange("2025-05-01", "2025-05-01", limits)).toBeNull();
  });
  it("asks for both real dates", () => {
    expect(checkRange("", "2025-05-31", limits)).toBe("Pick both dates.");
    expect(checkRange("2025-02-30", "2025-05-31", limits)).toBe("Pick both dates.");
    expect(checkRange("2025-05-01", "soon", limits)).toBe("Pick both dates.");
  });
  it("wants the start on or before the end", () => {
    expect(checkRange("2025-06-01", "2025-05-31", limits)).toBe("Pick a start date on or before the end date.");
  });
  it("keeps the dates inside the limits", () => {
    const text = "Pick dates from 2025-01-01 to 2026-02-01.";
    expect(checkRange("2024-12-31", "2025-05-31", limits)).toBe(text);
    expect(checkRange("2025-05-01", "2026-02-02", limits)).toBe(text);
  });
});
