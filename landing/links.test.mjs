import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { build } from "./build.mjs";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const L = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const BASE = "https://example.test/";

export function dashboardLinkProblem(href) {
  const url = new URL(href, BASE);
  if (url.origin !== new URL(BASE).origin) return null;
  const path = url.pathname;
  if (path === "/dashboard" || path.startsWith("/dashboard/")) {
    return "links to the old /dashboard/ path";
  }
  if (path === "/dashboard.html" && (url.searchParams.get("canister") ?? "").trim() === "") {
    return "links to the dashboard without a canister parameter";
  }
  return null;
}

function htmlFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith(".html")) {
      found.push(relative(dir, join(entry.parentPath ?? entry.path, entry.name)));
    }
  }
  return found.sort();
}

function hrefs(html) {
  const out = [];
  for (const m of html.matchAll(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    out.push((m[1] ?? m[2]).replaceAll("&amp;", "&"));
  }
  return out;
}

function internalLinks(html) {
  return hrefs(html)
    .map((href) => ({ href, url: new URL(href, BASE) }))
    .filter(({ url }) => url.origin === new URL(BASE).origin);
}

test("dashboardLinkProblem flags the links it is for", () => {
  for (const href of [
    "/dashboard/?site=landing",
    "/dashboard/",
    "/dashboard",
    "/dashboard.html",
    "/dashboard.html?site=landing",
    "/dashboard.html?canister=&site=landing",
  ]) {
    assert.ok(dashboardLinkProblem(href), `should flag ${href}`);
  }
});

test("dashboardLinkProblem accepts other links", () => {
  for (const href of [
    `/dashboard.html?canister=${A}&site=landing`,
    "/settings.html?canister=x",
    "/styles.css",
    "https://other.example/dashboard/",
  ]) {
    assert.equal(dashboardLinkProblem(href), null, `should accept ${href}`);
  }
});

test("built pages never link to /dashboard/ or to a dashboard without a canister", () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-links-"));
  return build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L, APP_CANISTER_ID: A }).then(
    () => {
      try {
        const files = htmlFiles(dir);
        assert.deepEqual(files, ["docs/index.html", "index.html"]);
        for (const file of files) {
          const html = readFileSync(join(dir, file), "utf8");
          assert.ok(!html.includes("%ANALYTICS_ID%"), `${file} still contains %ANALYTICS_ID%`);
          for (const { href } of internalLinks(html)) {
            const problem = dashboardLinkProblem(href);
            assert.equal(problem, null, `${file}: href "${href}" ${problem}`);
          }
        }

        const index = readFileSync(join(dir, "index.html"), "utf8");
        const stats = internalLinks(index).find(
          ({ url }) =>
            url.pathname === "/dashboard.html" &&
            url.searchParams.get("canister") === A &&
            url.searchParams.get("site") === "landing",
        );
        assert.ok(stats, "index.html has no stats link to /dashboard.html with canister and site=landing");

        const docs = readFileSync(join(dir, "docs", "index.html"), "utf8");
        assert.ok(hrefs(docs).includes("/index.html"), "docs header brand goes to /index.html");
        assert.ok(hrefs(docs).includes("/docs/index.html"), "docs header links to /docs/index.html");
        assert.ok(hrefs(docs).includes(`https://${A}.icp.net/sites/landing`), "docs header dashboard link goes to the app");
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
