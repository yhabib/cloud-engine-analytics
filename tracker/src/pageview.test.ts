import { describe, expect, it } from "vitest";
import { collectPageView } from "./pageview";

describe("collectPageView", () => {
  it("takes the path from pathname", () => {
    expect(collectPageView({ pathname: "/docs" }, { referrer: "" }).path).toBe("/docs");
  });
  it("uses / for an empty pathname", () => {
    expect(collectPageView({ pathname: "" }, { referrer: "" }).path).toBe("/");
  });
  it("gives null for an empty referrer", () => {
    expect(collectPageView({ pathname: "/" }, { referrer: "" }).referrer).toBeNull();
  });
  it("keeps a non-empty referrer", () => {
    expect(
      collectPageView({ pathname: "/" }, { referrer: "https://example.com/" }).referrer,
    ).toBe("https://example.com/");
  });
});
