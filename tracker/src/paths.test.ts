import { describe, expect, it } from "vitest";
import { groupPath, isExcluded, parseExclude, parsePatterns } from "./paths";

describe("parsePatterns", () => {
  it("handles empty input", () => {
    expect(parsePatterns(null)).toEqual([]);
    expect(parsePatterns(undefined)).toEqual([]);
    expect(parsePatterns("")).toEqual([]);
  });
  it("splits on whitespace and commas, keeps order", () => {
    expect(parsePatterns("/b/:x, /a/:y\n\t/c/:z,,")).toEqual(["/b/:x", "/a/:y", "/c/:z"]);
  });
  it.each([
    "/proposal/123",
    "/proposal/:id/",
    "proposal/:id",
    "/a//:id",
    "/:",
    "/a/:id-x",
    "/",
    ":id",
    "/a/:" + "x".repeat(33),
    "/a/b?:id",
    "/a/b#/:id",
    "/" + "a".repeat(200) + "/:id",
  ])("drops invalid %s", (p) => {
    expect(parsePatterns(p)).toEqual([]);
  });
  it("accepts valid ones", () => {
    expect(parsePatterns("/user/:principal/posts/:post /:a /a:b/:c")).toEqual([
      "/user/:principal/posts/:post",
      "/:a",
      "/a:b/:c",
    ]);
    expect(parsePatterns("/a/:" + "x".repeat(32))).toHaveLength(1);
  });
});

describe("path exclusions", () => {
  it.each([
    ["/admin/*", "/admin/a", true],
    ["/admin/*", "/admin/a/b", false],
    ["/admin/**", "/admin/a/b", true],
    ["/user/*/edit", "/user/a/edit", true],
    ["/settings", "/settings/", true],
    ["/settings", "/settings//", false],
    ["/settings", "/Settings", false],
    ["/settings", "/settings-old", false],
    ["/settings", "/a/settings", false],
    ["/", "/", true],
    ["/a.b", "/axb", false],
    ["/x(1)", "/x(1)", true],
    ["/x(1)", "/x1", false],
    ["/.+?^${}()|[]\\", "/.+?^${}()|[]\\", true],
  ])("matches %s against %s as %s", (rule, path, expected) => {
    expect(isExcluded(parseExclude(rule), path)).toBe(expected);
  });

  it("ignores invalid tokens before taking the first 30 rules", () => {
    const rules = parseExclude(Array.from({ length: 31 }, (_, i) => `ignore* /rule${i + 1}`).join(", "));
    expect(rules).toHaveLength(30);
    expect(isExcluded(rules, "/rule30")).toBe(true);
    expect(isExcluded(rules, "/rule31")).toBe(false);
  });
});

describe("groupPath", () => {
  const l = ["/proposal/:id", "/proposal/:id/:x", "/p/:a"];
  it("matches and returns the pattern text", () => {
    expect(groupPath(l, "/proposal/123")).toBe("/proposal/:id");
    expect(groupPath(l, "/proposal/123/")).toBe("/proposal/:id");
    expect(groupPath(l, "/proposal/1/2")).toBe("/proposal/:id/:x");
  });
  it("first match wins", () => {
    expect(groupPath(["/a/:x", "/a/:y"], "/a/1")).toBe("/a/:x");
  });
  it("returns the path unchanged without a match", () => {
    expect(groupPath(l, "/proposal/")).toBe("/proposal/");
    expect(groupPath(l, "/proposal//")).toBe("/proposal//");
    expect(groupPath(l, "/Proposal/1")).toBe("/Proposal/1");
    expect(groupPath(l, "/")).toBe("/");
    expect(groupPath([], "/a")).toBe("/a");
  });
  it("is idempotent", () => {
    expect(groupPath(l, "/proposal/:id")).toBe("/proposal/:id");
  });
});
