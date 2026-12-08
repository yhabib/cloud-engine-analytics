import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("memory docs target", () => {
  it("the README has a Memory section", () => {
    expect(read("../../../README.md").split("\n")).toContain("## Memory");
  });

  it("the landing docs have the memory anchor", () => {
    expect(read("../../../landing/docs/index.html")).toContain('id="memory"');
  });
});
