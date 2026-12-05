import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isValidPathPattern } from "../lib/validate.ts";

const text = readFileSync(new URL("../../canister/test/fixtures/path-patterns.mo", import.meta.url), "utf8");

const records = [];
for (const line of text.split("\n")) {
  const m = /^\s*(\w+) = "([^"]*)";$/.exec(line);
  if (!m) continue;
  if (m[1] === "title") records.push({});
  if (records.length > 0) records[records.length - 1][m[1]] = m[2];
}
const matches = records.filter((r) => "patterns" in r);
const invalid = records.filter((r) => "pattern" in r);

test("fixture has enough examples", () => {
  assert.ok(matches.length >= 10, `matches: ${matches.length}`);
  assert.ok(invalid.length >= 14, `invalid: ${invalid.length}`);
});

test("every pattern of every match is valid", () => {
  for (const r of matches)
    for (const p of r.patterns.split(" ")) assert.equal(isValidPathPattern(p), true, `${r.title}: ${p}`);
});

test("every invalid example is rejected", () => {
  for (const r of invalid) assert.equal(isValidPathPattern(r.pattern), false, `${r.title}: ${r.pattern}`);
});
