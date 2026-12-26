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
  it("uses the heading of the README in a build with no landing page", () => {
    expect(docsPart("csp-title", README)).toBe("https://github.com/yhabib/cloud-engine-analytics#tracker");
    expect(docsPart("origins-title", README)).toBe("https://github.com/yhabib/cloud-engine-analytics#sites");
  });
  it("each README heading of a part exists", () => {
    const readme = readFileSync(join(import.meta.dirname, "../../../README.md"), "utf8");
    const slugs = new Set(
      [...readme.matchAll(/^#{2,4} (.+)$/gm)].map((m) =>
        m[1]
          .toLowerCase()
          .replace(/[^a-z0-9 -]/g, "")
          .replaceAll(" ", "-"),
      ),
    );
    for (const part of ["origins-title", "csp-title", "optout-title", "docs-localhost", "docs-auto-events"]) {
      expect(slugs.has(new URL(docsPart(part, README)).hash.slice(1)), part).toBe(true);
    }
  });
});
