import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./build.ts";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const L = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const design = readFileSync(new URL("../design/icon.svg", import.meta.url));

function htmlFiles(dir: string, base: string = dir): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...htmlFiles(p, base));
    else if (e.name.endsWith(".html")) out.push(p.slice(base.length + 1));
  }
  return out;
}

test("every built page has exactly one favicon link, and the icon is the design icon", async () => {
  const dir = mkdtempSync(join(tmpdir(), "favicon-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    const pages = htmlFiles(dir);
    for (const p of ["index.html", "404.html", "docs/index.html", "dashboard.html", "settings.html"]) {
      assert.ok(pages.includes(p), `missing built page ${p}`);
    }
    for (const p of pages) {
      const html = readFileSync(join(dir, p), "utf8");
      const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html);
      assert.ok(head, `${p}: no <head>`);
      const links = head[1].match(/<link\s[^>]*\brel="icon"[^>]*>/gi) ?? [];
      assert.equal(links.length, 1, `${p}: expected one icon link`);
      assert.match(links[0], /^<link rel="icon" href="\/icon\.svg" type="image\/svg\+xml"( \/)?>$/, p);
    }
    assert.ok(readFileSync(join(dir, "icon.svg")).equals(design), "dist/icon.svg differs from design/icon.svg");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("landing/icon.svg does not exist", () => {
  assert.equal(existsSync(new URL("./icon.svg", import.meta.url)), false);
});
