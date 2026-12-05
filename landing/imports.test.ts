import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as esbuild from "esbuild";
import { checkImports, importSpecifiers } from "@cloud-engine-analytics/shared/import-check.mjs";
import { build } from "./build.ts";

test("no built file imports a .ts path or a file missing from the output", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-imports-"));
  try {
    await build(dir, {});
    assert.deepEqual(checkImports(esbuild, dir), []);
    assert.ok(existsSync(join(dir, "ui", "html.js")));
    for (const f of ["theme.js", "menu.js"]) {
      const specs = importSpecifiers(esbuild, readFileSync(join(dir, "ui", f), "utf8"));
      assert.ok(specs.includes("./html.js"), `ui/${f} imports: ${specs}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
