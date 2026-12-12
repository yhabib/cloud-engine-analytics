import { describe, expect, it } from "vitest";
import { cyclesValue, engineMeters, formatBytes, formatCycles } from "./canister-status.ts";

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

describe("engineMeters", () => {
  const base = {
    cycles: 5e12,
    memoryBytes: 4 * 1024 ** 2,
    stableMemoryBytes: 1024 ** 2,
  };

  it("cycles: share of the reference, full and nothing to top up at 0", () => {
    const [c] = engineMeters(base);
    expect(c).toMatchObject({
      label: "Cycles",
      value: "5.00 T cycles",
      share: 0.5,
      note: "50% of a 10 T top-up.",
    });
    expect(engineMeters({ ...base, cycles: 0 })[0]).toMatchObject({
      share: 1,
      note: "Nothing to top up.",
    });
    expect(engineMeters({ ...base, cycles: 5e12 * 10 })[0]?.share).toBe(1);
    expect(engineMeters({ ...base, cycles: 1e9 })[0]?.note).toBe("Under 1% of a 10 T top-up.");
  });

  it("memory: with a limit, without a limit and warning", () => {
    const gib = 1024 ** 3;
    expect(
      engineMeters({
        ...base,
        memoryBytes: 0.4 * gib,
        memoryLimitBytes: 4 * gib,
      })[1],
    ).toMatchObject({
      note: "10% of 4.0 GiB.",
      warn: false,
    });
    expect(engineMeters(base)[1]).toMatchObject({
      value: "4.0 MiB",
      share: 0,
      note: "No memory limit set.",
      warn: false,
    });
    expect(engineMeters({ ...base, memoryLimitBytes: 0 })[1]?.note).toBe("No memory limit set.");
    expect(
      engineMeters({
        ...base,
        memoryBytes: 3.5 * gib,
        memoryLimitBytes: 4 * gib,
      })[1]?.warn,
    ).toBe(true);
    expect(engineMeters({ ...base, lowMemory: true })[1]?.warn).toBe(true);
    expect(
      engineMeters({
        ...base,
        memoryBytes: 5 * gib,
        memoryLimitBytes: 4 * gib,
      })[1]?.share,
    ).toBe(1);
  });

  it("stable memory: under 1 %, a share and clamping", () => {
    expect(engineMeters(base)[2]).toMatchObject({
      value: "1.0 MiB",
      note: "Under 1% of 500 GiB.",
    });
    const s = engineMeters({ ...base, stableMemoryBytes: 15 * 1024 ** 3 })[2];
    expect(s).toMatchObject({ share: 0.03, note: "3% of 500 GiB." });
    expect(engineMeters({ ...base, stableMemoryBytes: 1024 ** 4 })[2]?.share).toBe(1);
  });
});
