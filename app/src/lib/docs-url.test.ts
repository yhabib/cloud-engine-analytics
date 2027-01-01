import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { docsPart, docsUrl } from "./docs-url.ts";

const README = "https://github.com/yhabib/cloud-engine-analytics#readme";
const fake = (content: string | null) =>
  ({ querySelector: () => (content === null ? null : { content }) }) as unknown as Pick<Document, "querySelector">;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("docsUrl", () => {
  it("returns the meta content", () => {
    expect(docsUrl(fake("https://abc.icp.net/docs/"))).toBe("https://abc.icp.net/docs/");
  });
  it("falls back when the meta is missing", () => {
    expect(docsUrl(fake(null))).toBe(README);
  });
  it("falls back when the content is empty", () => {
    expect(docsUrl(fake(""))).toBe(README);
  });
  it("falls back without a document", () => {
    expect(docsUrl(undefined)).toBe(README);
  });
  it("no source and no build config links to /docs/index.html", () => {
    const root = join(import.meta.dirname, "..");
    const files = [...sources(root), join(root, "../vite.config.ts")];
    const bad = files.filter((f) => readFileSync(f, "utf8").includes("/docs/index.html"));
    expect(bad).toEqual([]);
  });
});

describe("docsPart", () => {
  it("adds the part to a link with no fragment", () => {
    expect(docsPart("csp-title", "https://abc.icp.net/docs/")).toBe("https://abc.icp.net/docs/#csp-title");
  });
  it("uses the heading in docs/ in a build with no landing page", () => {
    const repo = "https://github.com/yhabib/cloud-engine-analytics";
    expect(docsPart("csp-title", README)).toBe(`${repo}/blob/main/docs/tracker.md#tracker`);
    expect(docsPart("origins-title", README)).toBe(`${repo}/blob/main/docs/canister.md#sites`);
  });
  it("each heading of a part exists in its file, and in the README for the released dashboards", () => {
    const root = join(import.meta.dirname, "../../..");
    const slugs = (file: string) =>
      new Set(
        [...readFileSync(join(root, file), "utf8").matchAll(/^#{1,4} (.+)$/gm)].map((m) =>
          m[1]
            .toLowerCase()
            .replace(/[^a-z0-9 -]/g, "")
            .replaceAll(" ", "-"),
        ),
      );
    for (const part of ["origins-title", "csp-title", "optout-title", "docs-localhost", "docs-auto-events", "memory"]) {
      const url = new URL(docsPart(part, README));
      const file = url.pathname.split("/blob/main/")[1];
      expect(file, part).toMatch(/^docs\/[a-z]+\.md$/);
      expect(slugs(file).has(url.hash.slice(1)), part).toBe(true);
      // Releases up to 0.2.2 link to the same heading in the README.
      expect(slugs("README.md").has(url.hash.slice(1)), part).toBe(true);
    }
  });
});
