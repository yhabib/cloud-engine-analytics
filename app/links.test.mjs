import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./build.mjs";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const fixture = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

function targets(html) {
  const out = [];
  for (const m of html.matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    out.push((m[1] ?? m[2]).replaceAll("&amp;", "&"));
  }
  return out;
}

function htmlFiles(dir, prefix = "") {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((e) => {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) return htmlFiles(dir, rel);
    return e.name.endsWith(".html") ? [rel] : [];
  });
}

// Returns the path part of an internal link, or null for any other link.
function internalPath(t) {
  if (!t.startsWith("/") || t.startsWith("//")) return null;
  return t.split(/[?#]/)[0];
}

function resolves(dir, path) {
  const file = join(dir, path.endsWith("/") ? `${path}index.html` : path);
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

test("every internal link of the built pages points to a file in dist", async () => {
  const dir = mkdtempSync(join(tmpdir(), "app-links-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A });
    const pages = htmlFiles(dir);
    for (const p of ["index.html", "site/index.html", "settings/index.html", "sites/index.html"]) {
      assert.ok(pages.includes(p), p);
    }
    for (const page of pages) {
      const all = targets(readFileSync(join(dir, page), "utf8"));
      assert.ok(all.length > 0, page);
      for (const t of all) {
        const path = internalPath(t);
        if (path === null) continue;
        assert.ok(resolves(dir, path), `${page}: ${t} does not resolve`);
        if (page !== "sites/index.html") assert.ok(!path.startsWith("/sites"), `${page}: ${t} is an old route`);
      }
    }

    const written = [
      ...fixture("../shared/fixtures/routes.json").map((r) => r.path),
      ...fixture("../shared/fixtures/custom-range.json").map((r) => r.path),
      ...fixture("../shared/fixtures/legacy-sites.json").map((r) => r.to),
      ...fixture("./settings/fixtures/add-site-links.json").map((r) => r.href),
    ];
    assert.ok(written.length > 0);
    for (const t of written) {
      const path = internalPath(t);
      assert.ok(path !== null, `${t} is not an internal path`);
      assert.ok(resolves(dir, path), `${t} does not resolve`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a path with no trailing slash or a folder does not resolve", async () => {
  const dir = mkdtempSync(join(tmpdir(), "app-links-"));
  try {
    await build(dir, {});
    assert.ok(resolves(dir, "/settings/"));
    assert.ok(!resolves(dir, "/settings"));
    assert.ok(!resolves(dir, "/sites/landing"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
