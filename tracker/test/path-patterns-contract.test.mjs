import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { groupPath, parsePatterns } from "../src/paths.ts";

const fixturePath = fileURLToPath(new URL("../../canister/test/fixtures/path-patterns.mo", import.meta.url));

const records = [];
let current = null;
for (const line of readFileSync(fixturePath, "utf8").split("\n")) {
  const m = /^\s*(\w+) = "([^"]*)";$/.exec(line);
  if (!m) continue;
  if (m[1] === "title") {
    current = {};
    records.push(current);
  }
  if (current) current[m[1]] = m[2];
}
const matches = records.filter((r) => "patterns" in r);
const invalid = records.filter((r) => "pattern" in r);

describe("path patterns contract fixture", () => {
  it("has enough examples", () => {
    expect(matches.length).toBeGreaterThanOrEqual(10);
    expect(invalid.length).toBeGreaterThanOrEqual(14);
  });

  for (const ex of matches) {
    it("match: " + ex.title, () => {
      const list = parsePatterns(ex.patterns);
      expect(list).toEqual(ex.patterns.split(" "));
      expect(groupPath(list, ex.path)).toBe(ex.grouped);
    });
  }

  for (const ex of invalid) {
    it("invalid: " + ex.title, () => {
      expect(parsePatterns(ex.pattern)).toEqual([]);
    });
  }
});
