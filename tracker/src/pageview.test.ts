import { describe, expect, it } from "vitest";
import { collectPageView } from "./pageview";

describe("collectPageView", () => {
  it("takes the path from pathname", () => {
    expect(collectPageView({ pathname: "/docs" }, { referrer: "" }).path).toBe("/docs");
  });
  it("uses / for an empty pathname", () => {
    expect(collectPageView({ pathname: "" }, { referrer: "" }).path).toBe("/");
  });
  it.each([
    ["https://news.ycombinator.com/item?id=1", "https://news.ycombinator.com"],
    ["https://example.com/", "https://example.com"],
    ["https://user:pw@WWW.Foo.com:81/x?y#z", "https://www.foo.com:81"],
    ["https://foo.com:443/a", "https://foo.com"],
    ["", ""],
    ["not a url", ""],
    ["about:blank", ""],
    ["android-app://com.google.android.gm/", ""],
  ])("normalizes referrer %j to %j", (referrer, origin) => {
    expect(collectPageView({ pathname: "/" }, { referrer }).referrer).toBe(origin);
  });
});
