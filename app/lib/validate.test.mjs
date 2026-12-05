import test from "node:test";
import assert from "node:assert/strict";
import { isValidSiteId, normalizeOrigin, parseOrigins, isValidPathPattern, parsePathPatterns, validateCreate } from "./validate.ts";

test("valid site ids", () => {
  for (const id of ["a", "my-site", "site-1", "0", "a".repeat(64), "-"]) assert.equal(isValidSiteId(id), true, id);
});

test("invalid site ids", () => {
  for (const id of ["", "a".repeat(65), "My-Site", "a b", "a_b", "a.b", "é", " a"]) assert.equal(isValidSiteId(id), false, id);
});

test("normalizeOrigin lowercases and drops one trailing slash", () => {
  assert.equal(normalizeOrigin("HTTPS://Example.COM"), "https://example.com");
  assert.equal(normalizeOrigin("https://example.com/"), "https://example.com");
  assert.equal(normalizeOrigin("http://example.com:8080"), "http://example.com:8080");
});

test("normalizeOrigin rejects bad origins", () => {
  for (const o of ["https://example.com/path", "https://example.com?x=1", "https://example.com#a", "example.com", "ftp://example.com", "https://", "http:///", "https://example.com//", ""]) {
    assert.equal(normalizeOrigin(o), null, o);
  }
});

test("parseOrigins splits on mixed separators, dedupes and reports invalid parts", () => {
  const r = parseOrigins("https://A.com, http://b.com\nhttps://a.com/  ftp://x.com,,\n  example.org https://b.com/p");
  assert.deepEqual(r.origins, ["https://a.com", "http://b.com"]);
  assert.deepEqual(r.invalid, ["ftp://x.com", "example.org", "https://b.com/p"]);
});

test("parseOrigins on empty text", () => {
  assert.deepEqual(parseOrigins(" \n, "), { origins: [], invalid: [] });
});

test("valid path patterns", () => {
  for (const p of ["/proposal/:id", "/user/:principal/posts/:post", "/:a", "/a/:" + "x".repeat(32), "/a-b/:id_1"]) assert.equal(isValidPathPattern(p), true, p);
});

test("invalid path patterns", () => {
  for (const p of ["/proposal/123", "/proposal/:id/", "proposal/:id", "/a//:id", "/:", "/a/:id-x", "/", "", "/a/:" + "x".repeat(33), "/a?/:id", "/a#/:id", "/a,b/:id", "/a b/:id", "/" + "a".repeat(200) + "/:id", null])
    assert.equal(isValidPathPattern(p), false, String(p));
  assert.equal(isValidPathPattern("/" + "a".repeat(190) + "/:id"), true);
});

test("parsePathPatterns splits, dedupes, keeps order and reports invalid parts", () => {
  assert.deepEqual(parsePathPatterns("/a/:id, /b/:x\n/a/:id\t/bad  nope,,"), { patterns: ["/a/:id", "/b/:x"], invalid: ["/bad", "nope"] });
  assert.deepEqual(parsePathPatterns(" \n"), { patterns: [], invalid: [] });
  assert.deepEqual(parsePathPatterns(undefined), { patterns: [], invalid: [] });
});

test("create validation errors", () => {
  const sites = [{ id: "taken", origins: [], isPublic: false }];
  const idMsg = "A site ID is 1-64 characters of a-z, 0-9 and -.";
  assert.equal(validateCreate("Bad ID", "https://a.com", sites).error, idMsg);
  assert.equal(validateCreate("", "https://a.com", sites).error, idMsg);
  assert.equal(validateCreate("taken", "https://a.com", sites).error, "A site with this ID already exists.");
  const bad = validateCreate("ok", "https://a.com ftp://b.com nope", sites).error;
  assert.match(bad, /ftp:\/\/b\.com/);
  assert.match(bad, /nope/);
  assert.equal(validateCreate("ok", "  \n ", sites).error, "A site needs at least one origin.");
});
