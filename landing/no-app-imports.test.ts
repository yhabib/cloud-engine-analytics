import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

const EXTENSIONS = new Set([".js", ".mjs", ".ts", ".html"]);
// Built so that this file does not match itself.
const NEEDLE = ["..", "app", ""].join("/");

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (EXTENSIONS.has(extname(entry.name))) files.push(path);
  }
  return files;
}

const files = walk(import.meta.dirname);

test("the walk found the landing sources", () => {
  assert.ok(files.length >= 10, `only ${files.length} files found`);
});

test("landing imports nothing from app/", () => {
  const hits: string[] = [];
  for (const file of files) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (line.includes(NEEDLE)) hits.push(`${file}:${i + 1}`);
      });
  }
  assert.deepEqual(hits, []);
});
