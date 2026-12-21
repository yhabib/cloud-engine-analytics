import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sharedDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { legacyTarget } from "./redirect.ts";
import { build } from "./build.ts";

const fixture: { legacy: string; path: string }[] = JSON.parse(
  readFileSync(join(sharedDir, "fixtures/routes.json"), "utf8"),
);
const APP = "https://app.example";

for (const { legacy, path } of fixture) {
  test(`legacyTarget maps ${legacy}`, () => {
    const url = new URL(legacy, "https://landing.example");
    assert.equal(legacyTarget(APP, url.pathname, url.search), APP + path);
  });
}

test("legacyTarget ignores other paths", () => {
  assert.equal(legacyTarget(APP, "/index.html", ""), null);
});

test("built redirect pages carry the app URL and load /redirect.js", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-redirect-"));
  const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
  try {
    await build(dir, { APP_CANISTER_ID: A, ANALYTICS_CANISTER_ID: A });
    for (const [page, path] of [
      ["dashboard.html", "/"],
      ["settings.html", "/settings/"],
    ]) {
      const html = readFileSync(join(dir, page), "utf8");
      assert.ok(html.includes(`<meta name="app-url" content="https://${A}.icp.net">`), page);
      assert.ok(html.includes('src="/redirect.js?v='), page);
      assert.ok(html.includes(`href="https://${A}.icp.net${path}"`), page);
    }
    assert.ok(existsSync(join(dir, "redirect.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
