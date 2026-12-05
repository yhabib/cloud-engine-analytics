import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { test } from "node:test";
import { fontsDir, sharedDir, stylesDir, uiDir } from "./paths.mjs";

test("the four paths are absolute", () => {
  for (const p of [sharedDir, stylesDir, fontsDir, uiDir]) assert.ok(isAbsolute(p), p);
});

test("the folders sit inside the shared folder", () => {
  assert.equal(stylesDir, join(sharedDir, "styles"));
  assert.equal(fontsDir, join(sharedDir, "fonts"));
  assert.equal(uiDir, join(sharedDir, "ui"));
});

test("sharedDir is the shared package", () => {
  const pkg = JSON.parse(readFileSync(join(sharedDir, "package.json"), "utf8"));
  assert.equal(pkg.name, "@cloud-engine-analytics/shared");
});
