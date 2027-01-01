import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("memory docs target", () => {
  it("the canister docs have a Memory section, and the README points to it", () => {
    expect(read("../../../docs/canister.md").split("\n")).toContain("## Memory");
    const readme = read("../../../README.md");
    expect(readme.split("\n")).toContain("### Memory");
    expect(readme).toContain("(docs/canister.md#memory)");
  });

  it("the landing docs have the memory anchor", () => {
    expect(read("../../../landing/docs/index.html")).toContain('id="memory"');
  });
});
