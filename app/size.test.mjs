import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { build } from "./build.mjs";
import { checkSizes, LIMITS } from "./size.mjs";

async function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "app-size-"));
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("built dashboard assets are within their gzipped size limits", () =>
  withTempDir(async (dir) => {
    await build(dir, {});
    for (const { file, size, limit, ok } of checkSizes(dir)) {
      assert.ok(ok, `${file}: ${size} bytes gzipped (must be less than ${limit})`);
    }
  }));

test("checkSizes reports gzipped sizes and accepts small files", () =>
  withTempDir((dir) => {
    const dashboard = "console.log('dashboard');";
    const styles = "body { margin: 0; }";
    writeFileSync(join(dir, "dashboard.js"), dashboard);
    writeFileSync(join(dir, "styles.css"), styles);
    assert.deepEqual(checkSizes(dir), [
      { file: "dashboard.js", size: gzipSync(dashboard).length, limit: 184320, ok: true },
      { file: "styles.css", size: gzipSync(styles).length, limit: 8192, ok: true },
    ]);
  }));

test("checkSizes rejects a file over its size limit", () =>
  withTempDir((dir) => {
    writeFileSync(join(dir, "dashboard.js"), randomBytes(300000));
    writeFileSync(join(dir, "styles.css"), "body { margin: 0; }");
    const [dashboard, styles] = checkSizes(dir);
    assert.ok(dashboard.size > LIMITS["dashboard.js"]);
    assert.equal(dashboard.ok, false);
    assert.equal(styles.ok, true);
  }));

test("checkSizes explains how to build a missing file", () =>
  withTempDir((dir) => {
    writeFileSync(join(dir, "dashboard.js"), "console.log('dashboard');");
    assert.throws(() => checkSizes(dir), {
      message: `styles.css not found in ${dir}: run \`npm run build\` first`,
    });
  }));
