import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  isValidPathPattern,
  isValidSiteId,
  normalizeOrigin,
  parseOrigins,
  parsePathPatterns,
  validateCreate,
} from "./validate.ts";

test("valid site ids", () => {
  for (const id of ["a", "my-site", "site-1", "0", "a".repeat(64), "-"]) expect(isValidSiteId(id), id).toBe(true);
});

test("invalid site ids", () => {
  for (const id of ["", "a".repeat(65), "My-Site", "a b", "a_b", "a.b", "é", " a"])
    expect(isValidSiteId(id), id).toBe(false);
});

test("normalizeOrigin lowercases and drops one trailing slash", () => {
  expect(normalizeOrigin("HTTPS://Example.COM")).toBe("https://example.com");
  expect(normalizeOrigin("https://example.com/")).toBe("https://example.com");
  expect(normalizeOrigin("http://example.com:8080")).toBe("http://example.com:8080");
});

test("normalizeOrigin rejects bad origins", () => {
  for (const o of [
    "https://example.com/path",
    "https://example.com?x=1",
    "https://example.com#a",
    "example.com",
    "ftp://example.com",
    "https://",
    "http:///",
    "https://example.com//",
    "",
  ]) {
    expect(normalizeOrigin(o), o).toBeNull();
  }
});

test("parseOrigins splits on mixed separators, dedupes and reports invalid parts", () => {
  const r = parseOrigins("https://A.com, http://b.com\nhttps://a.com/  ftp://x.com,,\n  example.org https://b.com/p");
  expect(r.origins).toEqual(["https://a.com", "http://b.com"]);
  expect(r.invalid).toEqual(["ftp://x.com", "example.org", "https://b.com/p"]);
});

test("parseOrigins on empty text", () => {
  expect(parseOrigins(" \n, ")).toEqual({ origins: [], invalid: [] });
});

test("valid path patterns", () => {
  for (const p of ["/proposal/:id", "/user/:principal/posts/:post", "/:a", `/a/:${"x".repeat(32)}`, "/a-b/:id_1"])
    expect(isValidPathPattern(p), p).toBe(true);
});

test("invalid path patterns", () => {
  for (const p of [
    "/proposal/123",
    "/proposal/:id/",
    "proposal/:id",
    "/a//:id",
    "/:",
    "/a/:id-x",
    "/",
    "",
    `/a/:${"x".repeat(33)}`,
    "/a?/:id",
    "/a#/:id",
    "/a,b/:id",
    "/a b/:id",
    `/${"a".repeat(200)}/:id`,
    null,
  ])
    expect(isValidPathPattern(p), String(p)).toBe(false);
  expect(isValidPathPattern(`/${"a".repeat(190)}/:id`)).toBe(true);
});

test("parsePathPatterns splits, dedupes, keeps order and reports invalid parts", () => {
  expect(parsePathPatterns("/a/:id, /b/:x\n/a/:id\t/bad  nope,,")).toEqual({
    patterns: ["/a/:id", "/b/:x"],
    invalid: ["/bad", "nope"],
  });
  expect(parsePathPatterns(" \n")).toEqual({ patterns: [], invalid: [] });
  expect(parsePathPatterns(undefined)).toEqual({ patterns: [], invalid: [] });
});

test("create validation errors", () => {
  const sites = [{ id: "taken" }];
  const idMsg = "A site ID is 1-64 characters of a-z, 0-9 and -.";
  expect(validateCreate("Bad ID", "https://a.com", sites)).toEqual({ error: idMsg });
  expect(validateCreate("", "https://a.com", sites)).toEqual({ error: idMsg });
  expect(validateCreate("taken", "https://a.com", sites)).toEqual({ error: "A site with this ID already exists." });
  const bad = validateCreate("ok", "https://a.com ftp://b.com nope", sites);
  expect(bad).toEqual({ error: "Invalid origins: ftp://b.com, nope" });
  expect(validateCreate("ok", "  \n ", sites)).toEqual({ error: "A site needs at least one origin." });
});

test("create validation returns the id and the origins", () => {
  expect(validateCreate(" ok ", "https://A.com/\nhttps://a.com", [])).toEqual({ id: "ok", origins: ["https://a.com"] });
});

describe("path pattern contract with the canister fixture", () => {
  const text = readFileSync(new URL("../../../canister/test/fixtures/path-patterns.mo", import.meta.url), "utf8");
  const records: Record<string, string>[] = [];
  for (const line of text.split("\n")) {
    const m = /^\s*(\w+) = "([^"]*)";$/.exec(line);
    if (!m) continue;
    if (m[1] === "title") records.push({});
    if (records.length > 0) records[records.length - 1][m[1]] = m[2];
  }
  const matches = records.filter((r) => "patterns" in r);
  const invalid = records.filter((r) => "pattern" in r);

  test("the fixture has enough examples", () => {
    expect(matches.length).toBeGreaterThanOrEqual(10);
    expect(invalid.length).toBeGreaterThanOrEqual(14);
  });
  test("every pattern of every match is valid", () => {
    for (const r of matches)
      for (const p of r.patterns.split(" ")) expect(isValidPathPattern(p), `${r.title}: ${p}`).toBe(true);
  });
  test("every invalid example is rejected", () => {
    for (const r of invalid) expect(isValidPathPattern(r.pattern), `${r.title}: ${r.pattern}`).toBe(false);
  });
});
