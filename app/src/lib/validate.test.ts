import { readFileSync } from "node:fs";
import type { Funnel, Goal } from "@cloud-engine-analytics/shared/api-types.ts";
import { describe, expect, test } from "vitest";
import {
  checkFunnel,
  checkGoal,
  invalidField,
  isValidPathPattern,
  keptError,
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
  expect(validateCreate("Bad ID", "https://a.com", sites)).toEqual({
    error: "A site ID has 1 to 64 characters: lowercase letters, digits and hyphens.",
    field: "id",
  });
  expect(validateCreate(" ", "", sites)).toEqual({
    error: "Enter a site ID. It has 1 to 64 characters: lowercase letters, digits and hyphens.",
    field: "id",
  });
  expect(validateCreate("taken", "https://a.com", sites)).toEqual({
    error: "A site with this ID already exists.",
    field: "id",
  });
  const bad = validateCreate("ok", "https://a.com ftp://b.com nope", sites);
  expect(bad).toEqual({ error: "Invalid origins: ftp://b.com, nope", field: "origins" });
  expect(validateCreate("ok", "  \n ", sites)).toEqual({
    error: "A site needs at least one origin.",
    field: "origins",
  });
});

test("a field is marked while the shown error is about it", () => {
  const empty = validateCreate("", "");
  const { error } = empty as { error: string };
  expect(invalidField(error, empty, "id")).toBe(true);
  expect(invalidField(error, empty, "origins")).toBeUndefined();
  // No error on screen, an error of the canister, and a form that is correct now.
  expect(invalidField("", empty, "id")).toBeUndefined();
  expect(invalidField("site limit", empty, "id")).toBeUndefined();
  expect(invalidField(error, validateCreate("shop", "https://shop.example"), "id")).toBeUndefined();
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

describe("checkGoal", () => {
  const goal = (name: string): Goal => ({ name, kind: { event: "e" }, currency: null });

  test("builds trimmed event and path goals with null currency", () => {
    expect(checkGoal({ name: " Signup ", kind: "event", value: " signup ", currency: "" }, [])).toEqual({
      goal: { name: "Signup", kind: { event: "signup" }, currency: null },
    });
    expect(checkGoal({ name: "Docs", kind: "path", value: " /docs/* ", currency: "" }, [])).toEqual({
      goal: { name: "Docs", kind: { path: "/docs/*" }, currency: null },
    });
    expect(checkGoal({ name: "Any", kind: "path", value: "*", currency: "" }, [])).toEqual({
      goal: { name: "Any", kind: { path: "*" }, currency: null },
    });
  });

  test("saves the folder path for a path with index.html, and keeps an event name", () => {
    const kind = (kind: "event" | "path", value: string) => {
      const r = checkGoal({ name: "G", kind, value, currency: "" }, []);
      return "goal" in r ? r.goal.kind : r;
    };
    expect(kind("path", "/docs/index.html")).toEqual({ path: "/docs/" });
    expect(kind("path", "/index.html")).toEqual({ path: "/" });
    expect(kind("event", "/index.html")).toEqual({ event: "/index.html" });
  });

  test("checks the currency of an event goal", () => {
    const run = (kind: "event" | "path", value: string, currency: string) =>
      checkGoal({ name: "G", kind, value, currency }, []);
    expect(run("event", "e", "")).toEqual({ goal: { name: "G", kind: { event: "e" }, currency: null } });
    for (const c of ["usd", " usd ", "USD"])
      expect(run("event", "e", c), c).toEqual({ goal: { name: "G", kind: { event: "e" }, currency: "USD" } });
    for (const c of ["US", "USDT", "US1", "€"])
      expect(run("event", "e", c), c).toEqual({ error: "A currency is 3 letters A to Z, for example USD." });
    expect(run("path", "/x", "usd")).toEqual({ goal: { name: "G", kind: { path: "/x" }, currency: null } });
    expect(run("path", "/x", "€€")).toEqual({ goal: { name: "G", kind: { path: "/x" }, currency: null } });
  });

  test("enforces the 20 goals limit", () => {
    const nineteen = Array.from({ length: 19 }, (_, i) => goal(`g${i}`));
    const twenty = [...nineteen, goal("g19")];
    expect(checkGoal({ name: "g20", kind: "event", value: "e", currency: "" }, nineteen)).toEqual({
      goal: { name: "g20", kind: { event: "e" }, currency: null },
    });
    expect(checkGoal({ name: "", kind: "event", value: "", currency: "" }, twenty)).toEqual({
      error: "A site has at most 20 goals.",
    });
  });

  test("checks goal name length in characters (1 to 64)", () => {
    expect(checkGoal({ name: "   ", kind: "event", value: "e", currency: "" }, [])).toEqual({
      error: "A goal name has 1 to 64 characters.",
    });
    expect(checkGoal({ name: "a".repeat(64), kind: "event", value: "e", currency: "" }, [])).toEqual({
      goal: { name: "a".repeat(64), kind: { event: "e" }, currency: null },
    });
    expect(checkGoal({ name: "a".repeat(65), kind: "event", value: "e", currency: "" }, [])).toEqual({
      error: "A goal name has 1 to 64 characters.",
    });
    // 64 emoji characters = 128 UTF-16 code units, still valid.
    const emoji64 = "🎯".repeat(64);
    expect(emoji64.length).toBe(128);
    expect(checkGoal({ name: emoji64, kind: "event", value: "e", currency: "" }, [])).toEqual({
      goal: { name: emoji64, kind: { event: "e" }, currency: null },
    });
    expect(checkGoal({ name: "🎯".repeat(65), kind: "event", value: "e", currency: "" }, [])).toEqual({
      error: "A goal name has 1 to 64 characters.",
    });
  });

  test("rejects duplicate names case-sensitively", () => {
    const existing = [goal("Signup")];
    expect(checkGoal({ name: "Signup", kind: "event", value: "signup", currency: "" }, existing)).toEqual({
      error: "A goal with this name exists.",
    });
    expect(checkGoal({ name: "signup", kind: "event", value: "signup", currency: "" }, existing)).toEqual({
      goal: { name: "signup", kind: { event: "signup" }, currency: null },
    });
  });

  test("checks value presence and path prefix", () => {
    expect(checkGoal({ name: "Signup", kind: "event", value: "  ", currency: "" }, [])).toEqual({
      error: "Enter an event name.",
    });
    expect(checkGoal({ name: "Docs", kind: "path", value: "  ", currency: "" }, [])).toEqual({
      error: "Enter a path.",
    });
    expect(checkGoal({ name: "Docs", kind: "path", value: "docs/intro", currency: "" }, [])).toEqual({
      error: "A path starts with /.",
    });
  });
});

describe("checkFunnel", () => {
  const ev = (value: string) => ({ kind: "event" as const, value });
  const pa = (value: string) => ({ kind: "path" as const, value });
  const two = [ev("a"), ev("b")];
  const err = (name: string, steps: { kind: "event" | "path"; value: string }[], existing: Funnel[] = []) => {
    const r = checkFunnel({ name, steps }, existing);
    return "error" in r ? r.error : "ok";
  };
  const stored = (name: string): Funnel => ({ name, steps: [{ event: "a" }, { event: "b" }] });

  test("trims and keeps the order of the steps", () => {
    expect(checkFunnel({ name: " Checkout ", steps: [ev(" add "), pa(" /checkout/* "), ev("buy")] }, [])).toEqual({
      funnel: { name: "Checkout", steps: [{ event: "add" }, { path: "/checkout/*" }, { event: "buy" }] },
    });
  });
  test("saves the folder path for a step with index.html", () => {
    expect(checkFunnel({ name: "f", steps: [pa("/docs/index.html"), ev("b")] }, [])).toEqual({
      funnel: { name: "f", steps: [{ path: "/docs/" }, { event: "b" }] },
    });
  });
  test("accepts * and /docs/* paths", () => {
    expect(err("f", [pa("*"), pa("/docs/*")])).toBe("ok");
  });
  test("accepts 2 and 8 steps, rejects 1 and 9", () => {
    expect(
      err(
        "f",
        Array.from({ length: 2 }, () => ev("a")),
      ),
    ).toBe("ok");
    expect(
      err(
        "f",
        Array.from({ length: 8 }, () => ev("a")),
      ),
    ).toBe("ok");
    expect(err("f", [ev("a")])).toBe("A funnel has 2 to 8 steps.");
    expect(
      err(
        "f",
        Array.from({ length: 9 }, () => ev("a")),
      ),
    ).toBe("A funnel has 2 to 8 steps.");
  });
  test("name length counts characters", () => {
    expect(err("😀", two)).toBe("ok");
    expect(err("😀".repeat(64), two)).toBe("ok");
    expect(err("😀".repeat(65), two)).toBe("A funnel name has 1 to 64 characters.");
    expect(err("  ", two)).toBe("A funnel name has 1 to 64 characters.");
  });
  test("10 funnels limit, duplicates are case-sensitive", () => {
    const ten = Array.from({ length: 10 }, (_, i) => stored(`f${i}`));
    expect(err("new", two, ten)).toBe("A site has at most 10 funnels.");
    expect(err("new", two, ten.slice(0, 9))).toBe("ok");
    expect(err("f1", two, [stored("f1")])).toBe("A funnel with this name exists.");
    expect(err("F1", two, [stored("f1")])).toBe("ok");
  });
  test("step errors", () => {
    expect(err("f", [ev("a"), ev(" ")])).toBe("Step 2: enter an event name.");
    expect(err("f", [pa(""), ev("a")])).toBe("Step 1: enter a path.");
    expect(err("f", [ev("a"), pa("docs")])).toBe("Step 2: a path starts with / or is *.");
  });
  test("order of the checks", () => {
    const ten = Array.from({ length: 10 }, (_, i) => stored(`f${i}`));
    expect(err("", [], ten)).toBe("A site has at most 10 funnels.");
    expect(err("", [], [])).toBe("A funnel name has 1 to 64 characters.");
    expect(err("f0", [], [stored("f0")])).toBe("A funnel with this name exists.");
    expect(err("f", [ev("")])).toBe("A funnel has 2 to 8 steps.");
    expect(err("f", [ev(""), pa("x")])).toBe("Step 1: enter an event name.");
  });
});

test("an error stays only while it is true", () => {
  const error = (validateCreate("A", "") as { error: string }).error;
  expect(keptError(error, validateCreate("A b", ""))).toBe(error);
  expect(keptError(error, validateCreate("shop", ""))).toBe("");
  expect(keptError(error, validateCreate("shop", "https://shop.example"))).toBe("");
});
