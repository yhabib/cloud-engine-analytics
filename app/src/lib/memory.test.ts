import { describe, expect, it } from "vitest";
import { MEMORY_WARNING_RATIO, memoryDocsUrl, memoryShare, memoryWarning } from "./memory.ts";

const r = (memoryBytes: number, memoryLimitBytes: number | null, lowMemory: boolean | null = false) => ({
  memoryBytes,
  memoryLimitBytes,
  lowMemory,
});

describe("memory", () => {
  it("warns at 80 % of the limit and above, not below", () => {
    expect(MEMORY_WARNING_RATIO).toBe(0.8);
    expect(memoryWarning(r(799, 1000))).toBe(false);
    expect(memoryWarning(r(800, 1000))).toBe(true);
    expect(memoryWarning(r(900, 1000))).toBe(true);
  });

  it("warns while the guard is on, even with a low share", () => {
    expect(memoryWarning(r(10, 1000, true))).toBe(true);
    expect(memoryWarning(r(10, null, true))).toBe(true);
  });

  it("does not warn without a limit or with a 0 limit", () => {
    expect(memoryWarning(r(900, null, null))).toBe(false);
    expect(memoryWarning(r(900, 0))).toBe(false);
  });

  it("gives the share of the limit", () => {
    expect(memoryShare(r(500, 1000))).toBe(0.5);
    expect(memoryShare(r(500, null))).toBeNull();
    expect(memoryShare(r(500, 0))).toBeNull();
  });

  it("replaces the fragment of the docs URL with #memory", () => {
    expect(memoryDocsUrl("https://github.com/yhabib/cloud-engine-analytics#readme")).toBe(
      "https://github.com/yhabib/cloud-engine-analytics#memory",
    );
    expect(memoryDocsUrl("https://abc.icp.net/docs/index.html")).toBe("https://abc.icp.net/docs/index.html#memory");
  });
});
