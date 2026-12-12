import { describe, expect, it } from "vitest";
import { hostOf } from "./useOverview.ts";

describe("hostOf", () => {
  it("takes the host of the first origin", () => {
    expect(hostOf(["https://example.com", "https://b.org"])).toBe("example.com");
    expect(hostOf(["http://localhost:4943"])).toBe("localhost:4943");
  });
  it("is null when there is none or it does not parse", () => {
    expect(hostOf([])).toBeNull();
    expect(hostOf(["not a url"])).toBeNull();
  });
});
