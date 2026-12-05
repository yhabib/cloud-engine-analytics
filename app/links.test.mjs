import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./build.mjs";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";

function targets(html) {
  const out = [];
  for (const m of html.matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    out.push((m[1] ?? m[2]).replaceAll("&amp;", "&"));
  }
  return out;
}

test("every local link of the built pages resolves", async () => {
  const dir = mkdtempSync(join(tmpdir(), "app-links-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A });
    for (const page of ["index.html", "settings/index.html", "404.html"]) {
      const html = readFileSync(join(dir, page), "utf8");
      const all = targets(html);
      assert.ok(all.length > 0, page);
      for (const t of all) {
        assert.ok(!/^\/(dashboard|settings)\.html(?:[?#]|$)/.test(t), `${page}: ${t} is an old page`);
        if (!t.startsWith("/") || t.startsWith("//")) continue;
        const path = t.split(/[?#]/)[0];
        const ok =
          path === "/sites" ||
          path === "/settings" ||
          /^\/sites\/[a-z0-9-]{1,64}$/.test(path) ||
          (path !== "/" && existsSync(join(dir, path)));
        assert.ok(ok, `${page}: ${t} does not resolve`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
