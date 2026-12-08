import { describe, expect, it } from "vitest";
import { cyclesValue, formatBytes, formatCycles } from "./canister-status.ts";

describe("canister-status", () => {
  it("formats cycles in T or B", () => {
    expect(formatCycles(1234567890123)).toBe("1.23 T cycles");
    expect(formatCycles(0)).toBe("0.00 T cycles");
    expect(formatCycles(5000000000)).toBe("5.00 B cycles");
    expect(formatCycles(10000000000)).toBe("0.01 T cycles");
    expect(formatCycles(Number.NaN)).toBe("0.00 T cycles");
  });

  it("shows Included in your engine for 0 cycles and the balance above 0", () => {
    expect(cyclesValue(0)).toBe("Included in your engine");
    expect(cyclesValue(Number.NaN)).toBe("Included in your engine");
    expect(cyclesValue(5_000_000_000_000)).toBe("5.00 T cycles");
    expect(cyclesValue(5_000_000_000)).toBe("5.00 B cycles");
  });

  it("formats bytes with binary units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KiB");
    expect(formatBytes(52428800)).toBe("50.0 MiB");
    expect(formatBytes(2147483648)).toBe("2.0 GiB");
  });
});
