import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { build } from "./build.ts";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const APP = "bbbbb-ccccc-ddddd-eeeee-cai";
const APP_ORIGIN = `https://${APP}.icp.net`;
const L = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const BASE = "https://example.test/";

const REDIRECT_PAGES = ["dashboard.html", "settings.html"];

export function legacyLinkProblem(href: string): string | null {
  const url = new URL(href, BASE);
  if (url.origin !== new URL(BASE).origin) return null;
  const path = url.pathname;
  if (path === "/dashboard" || path.startsWith("/dashboard/")) return "links to the old /dashboard/ path";
  if (path === "/dashboard.html" || path === "/settings.html") return `links to ${path}`;
  return null;
}

export function staleAppPathProblem(href: string, appOrigin: string = APP_ORIGIN): string | null {
  const url = new URL(href, BASE);
  if (url.origin !== appOrigin && url.origin !== new URL(BASE).origin) return null;
  const path = url.pathname;
  if (path === "/sites" || path.startsWith("/sites/")) return `links to the old ${path} path`;
  if (path === "/settings") return "links to /settings without a trailing slash";
  return null;
}

function htmlFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith(".html")) {
      found.push(relative(dir, join(entry.parentPath, entry.name)));
    }
  }
  return found.sort();
}

function hrefs(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    out.push((m[1] ?? m[2]).replaceAll("&amp;", "&"));
  }
  return out;
}

function internalLinks(html: string) {
  return hrefs(html)
    .map((href) => ({ href, url: new URL(href, BASE) }))
    .filter(({ url }) => url.origin === new URL(BASE).origin);
}

test("legacyLinkProblem flags the links it is for", () => {
  for (const href of [
    "/dashboard/?site=landing",
    "/dashboard/",
    "/dashboard",
    "/dashboard.html",
    "/settings.html?canister=x",
  ]) {
    assert.ok(legacyLinkProblem(href), `should flag ${href}`);
  }
});

test("legacyLinkProblem accepts other links", () => {
  for (const href of [
    "/styles.css",
    "/index.html",
    "https://other.example/dashboard/",
    `https://${A}.icp.net/site/?id=landing`,
  ]) {
    assert.equal(legacyLinkProblem(href), null, `should accept ${href}`);
  }
});

test("staleAppPathProblem flags /sites, /sites/* and /settings without a slash", () => {
  for (const href of [
    `${APP_ORIGIN}/sites`,
    `${APP_ORIGIN}/sites/`,
    `${APP_ORIGIN}/sites/landing`,
    `${APP_ORIGIN}/settings`,
    `${APP_ORIGIN}/settings?canister=x`,
    "/sites",
    "/sites/landing",
    "/settings",
  ]) {
    assert.ok(staleAppPathProblem(href), `should flag ${href}`);
  }
});

test("staleAppPathProblem accepts the new app paths and other origins", () => {
  for (const href of [
    `${APP_ORIGIN}/`,
    `${APP_ORIGIN}/site/?id=landing`,
    `${APP_ORIGIN}/settings/`,
    `${APP_ORIGIN}/settings/?canister=x#add-site`,
    "/site/?id=landing",
    "/settings/",
    "https://other.example/sites/landing",
    "https://other.example/settings",
  ]) {
    assert.equal(staleAppPathProblem(href), null, `should accept ${href}`);
  }
});

test("built pages link to the app, never to the old dashboard or settings pages", () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-links-"));
  const env = { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L, APP_CANISTER_ID: APP };
  return build(dir, env).then(
    () => {
      try {
        const files = htmlFiles(dir);
        assert.deepEqual(files, ["dashboard.html", "docs/index.html", "index.html", "settings.html"]);
        for (const file of files) {
          const html = readFileSync(join(dir, file), "utf8");
          assert.ok(!html.includes("%APP_URL%"), `${file} still contains %APP_URL%`);
          for (const href of hrefs(html)) {
            const stale = staleAppPathProblem(href);
            assert.equal(stale, null, `${file}: href "${href}" ${stale}`);
            if (REDIRECT_PAGES.includes(file)) continue;
            const problem = legacyLinkProblem(href);
            assert.equal(problem, null, `${file}: href "${href}" ${problem}`);
          }
        }
        const index = hrefs(readFileSync(join(dir, "index.html"), "utf8"));
        assert.ok(index.includes(`https://${APP}.icp.net/site/?id=landing`), "index.html links to the app dashboard");
        const docs = hrefs(readFileSync(join(dir, "docs", "index.html"), "utf8"));
        assert.ok(docs.includes("/index.html"), "docs header brand goes to /index.html");
        assert.ok(docs.includes("/docs/index.html"), "docs header links to /docs/index.html");
        assert.ok(
          docs.includes(`https://${APP}.icp.net/site/?id=landing`),
          "docs header dashboard link goes to the app",
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    (err) => {
      rmSync(dir, { recursive: true, force: true });
      throw err;
    },
  );
});
