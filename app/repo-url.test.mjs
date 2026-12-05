import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GITHUB_URL, renderFooter } from "@cloud-engine-analytics/shared/shell.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skipDirs = new Set([".git", "node_modules", "dist", "lib", ".mops"]);
const binary = /\.(woff2?|png|jpe?g|gif|ico|webp|wasm|gz|zip|pdf)$/i;

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!skipDirs.has(e.name)) yield* walk(join(dir, e.name));
    } else if (e.isFile() && !binary.test(e.name)) yield join(dir, e.name);
  }
}

test("GITHUB_URL is the real repository", () => {
  assert.equal(GITHUB_URL, "https://github.com/yhabib/cloud-engine-analytics");
});

test("README clone line matches GITHUB_URL", () => {
  const readme = readFileSync(join(root, "README.md"), "utf8");
  assert.ok(readme.split("\n").includes(`git clone ${GITHUB_URL}`));
});

test("no file uses the old repository URL", () => {
  const old = ["github.com", "dfinity", "cloud-engine-analytics"].join("/");
  const hits = [...walk(root)].filter((f) => readFileSync(f, "utf8").includes(old));
  assert.deepEqual(hits, []);
});

test("footer links to the repository", () => {
  assert.ok(renderFooter().includes('href="https://github.com/yhabib/cloud-engine-analytics"'));
});
