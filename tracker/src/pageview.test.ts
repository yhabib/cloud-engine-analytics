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
    ["/", "#/about", "/about"],
    ["/app/", "#/about", "/app/about"],
    ["/app", "#/about", "/app/about"],
    ["/", "#/about?token=x", "/about"],
    ["/", "#/a#b", "/a"],
    ["/", "#/", "/"],
    ["/app/", "#/", "/app/"],
    ["/a", "#section", "/a"],
    ["/a", "", "/a"],
  ])("hash routes: %j + %j -> %j", (pathname, hash, path) => {
    expect(collectPageView({ pathname, hash }, { referrer: "" }, true).path).toBe(path);
  });
  it("ignores the hash when hash routes are off", () => {
    expect(collectPageView({ pathname: "/", hash: "#/about" }, { referrer: "" }, false).path).toBe("/");
    expect(collectPageView({ pathname: "/", hash: "#/about" }, { referrer: "" }).path).toBe("/");
  });
  it("treats a missing hash as empty", () => {
    expect(collectPageView({ pathname: "/a" }, { referrer: "" }, true).path).toBe("/a");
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
