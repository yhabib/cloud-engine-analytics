import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sharedDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { build } from "./build.mjs";

const STATUSES = new Set([200, 301, 302, 307, 308, 404, 410]);
const isFile = (p) => existsSync(p) && statSync(p).isFile();

function parseRules(dir) {
  const file = join(dir, "_redirects");
  assert.ok(existsSync(file), "_redirects is missing");
  const rules = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    const fields = line.trim().split(/\s+/);
    assert.equal(fields.length, 3, `bad rule: ${line}`);
    const status = Number(fields[2]);
    assert.ok(STATUSES.has(status), `bad status: ${line}`);
    rules.push({ from: fields[0], to: fields[1], status });
  }
  return rules;
}

// Models the asset canister: file, directory index, rules (first match), 404.html.
function resolve(dir, rules, pathname) {
  const file = (p) => join(dir, p);
  if (pathname !== "/" && isFile(file(pathname))) return { file: pathname.slice(1), status: 200 };
  if (pathname.endsWith("/") && isFile(file(pathname + "index.html"))) {
    return { file: pathname.slice(1) + "index.html", status: 200 };
  }
  if (!pathname.endsWith("/") && isFile(file(pathname + "/index.html"))) {
    return { file: pathname.slice(1) + "/index.html", status: 307 };
  }
  for (const r of rules) {
    const hit = r.from.endsWith("/*") ? pathname.startsWith(r.from.slice(0, -1)) : pathname === r.from;
    if (hit) return { file: r.to.slice(1), status: r.status };
  }
  return { file: "404.html", status: 404 };
}

async function served(fn) {
  const dir = mkdtempSync(join(tmpdir(), "app-serve-"));
  try {
    await build(dir, {});
    return await fn(dir, parseRules(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("dashboard paths are served index.html with status 200", () =>
  served((dir, rules) => {
    const fixtures = JSON.parse(readFileSync(join(sharedDir, "fixtures/routes.json"), "utf8"));
    const paths = fixtures
      .filter((f) => f.route !== null)
      .map((f) => f.path.split("?")[0])
      .filter((p) => p === "/");
    for (const p of [...paths, "/sites/landing/"]) {
      assert.deepEqual(resolve(dir, rules, p), { file: "index.html", status: 200 }, p);
    }
  }));

test("/site/ and /sites/ are files of their own", () =>
  served((dir, rules) => {
    assert.deepEqual(resolve(dir, rules, "/site/"), { file: "site/index.html", status: 200 });
    assert.deepEqual(resolve(dir, rules, "/sites/"), { file: "sites/index.html", status: 200 });
  }));

test("settings and static files resolve to themselves", () =>
  served((dir, rules) => {
    assert.deepEqual(resolve(dir, rules, "/settings/"), { file: "settings/index.html", status: 200 });
    assert.deepEqual(resolve(dir, rules, "/settings"), { file: "settings/index.html", status: 307 });
    assert.deepEqual(resolve(dir, rules, "/"), { file: "index.html", status: 200 });
    const font = readdirSync(join(dir, "fonts"))[0];
    for (const p of [
      "/icon.svg",
      "/styles.css",
      "/dashboard.js",
      "/settings.js",
      "/tracker.js",
      "/ui/theme.js",
      `/fonts/${font}`,
    ]) {
      assert.deepEqual(resolve(dir, rules, p), { file: p.slice(1), status: 200 }, p);
    }
  }));

test("unknown paths get 404.html", () =>
  served((dir, rules) => {
    for (const p of ["/nope", "/dashboard.html"]) {
      assert.deepEqual(resolve(dir, rules, p), { file: "404.html", status: 404 }, p);
    }
  }));

test("404.html links to / and uses absolute paths only", () =>
  served((dir) => {
    const html = readFileSync(join(dir, "404.html"), "utf8");
    assert.ok(html.includes('href="/"'));
    assert.ok(!html.includes("%"));
    assert.ok(!html.includes("dashboard.js"));
    for (const m of html.matchAll(/\s(?:href|src)\s*=\s*"([^"]*)"/gi)) {
      assert.ok(/^(\/(?!\/)|https?:\/\/)/.test(m[1]), `not absolute: ${m[1]}`);
    }
  }));
