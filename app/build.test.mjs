import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stylesDir, uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { build, renderHtml } from "./build.mjs";
import { GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const L = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const read = (p) => readFileSync(new URL(p, import.meta.url));

async function built(env, fn) {
  const dir = mkdtempSync(join(tmpdir(), "app-build-"));
  try {
    await build(dir, env);
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("build writes every output file", () =>
  built({ ANALYTICS_CANISTER_ID: A }, (dir) => {
    for (const f of [
      "index.html",
      "site/index.html",
      "settings/index.html",
      "sites/index.html",
      "sites-redirect.js",
      "404.html",
      "_redirects",
      "dashboard.js",
      "settings.js",
      "styles.css",
      "icon.svg",
      "tracker.js",
      "ui/theme.js",
      "ui/html.js",
      "ui/shell.js",
    ]) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    assert.deepEqual(readdirSync(join(dir, "fonts")).sort(), [
      "switzer-400.woff2",
      "switzer-500.woff2",
      "switzer-600.woff2",
    ]);
    for (const f of ["dashboard.html", "settings.html"]) assert.ok(!existsSync(join(dir, f)), f);
  }));

test("tracker.js and icon.svg are copies of their sources", () =>
  built({}, (dir) => {
    assert.ok(readFileSync(join(dir, "tracker.js")).equals(read("../tracker/dist/tracker.js")));
    assert.ok(readFileSync(join(dir, "icon.svg")).equals(read("../design/icon.svg")));
  }));

test("styles.css starts with tokens, then base, then the rest sorted", () =>
  built({}, (dir) => {
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    assert.ok(css.startsWith(":root{"));
    const order = ["*,*:before,*:after{", ".button{", ".tabs__list{"].map((rule) => css.indexOf(rule));
    assert.ok(
      order.every((i) => i > 0),
      `rules missing: ${order}`,
    );
    assert.ok(order[0] < order[1] && order[1] < order[2], `order: ${order}`);
  }));

test("styles.css is minified and keeps the font urls", () =>
  built({}, (dir) => {
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    const source = [stylesDir, fileURLToPath(new URL("./styles/", import.meta.url))]
      .flatMap((dir) =>
        readdirSync(dir)
          .filter((f) => f.endsWith(".css"))
          .map((f) => join(dir, f)),
      )
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    assert.ok(!css.includes("/*"));
    assert.ok(css.length < source.length);
    assert.ok(css.includes("url(/fonts/switzer-400.woff2)") || css.includes('url("/fonts/switzer-400.woff2")'));
  }));

test("the pages carry the canister id in the meta and the docs link", () =>
  built({ ANALYTICS_CANISTER_ID: ` ${A}\n`, LANDING_CANISTER_ID: L }, (dir) => {
    for (const f of ["index.html", "settings/index.html"]) {
      const out = readFileSync(join(dir, f), "utf8");
      assert.ok(out.includes(`<meta name="analytics-canister-id" content="${A}">`), f);
      assert.ok(!out.includes("%"), f);
      assert.ok(out.includes(`href="https://${L}.icp.net/docs/index.html"`), f);
    }
  }));

test("without env the meta is empty and docs go to the readme", () =>
  built({}, (dir) => {
    const out = readFileSync(join(dir, "index.html"), "utf8");
    assert.ok(out.includes('<meta name="analytics-canister-id" content="">'));
    assert.ok(out.includes(`href="${GITHUB_URL}#readme"`));
  }));

test("invalid ids are dropped", () => {
  for (const v of ["", "ABCDE-FGHIJ", '"><script>', "aaaaa"]) {
    assert.equal(renderHtml("[%ANALYTICS_ID%]", { ANALYTICS_CANISTER_ID: v }), "[]", v);
    assert.ok(renderHtml("%DOCS_URL%", { LANDING_CANISTER_ID: v }).endsWith("#readme"), v);
  }
});

test("dist/site/index.html equals dist/index.html", () =>
  built({ ANALYTICS_CANISTER_ID: A }, (dir) => {
    assert.ok(readFileSync(join(dir, "site/index.html")).equals(readFileSync(join(dir, "index.html"))));
  }));

test("the header links home and dashboard to /", () => {
  const out = renderHtml("<!-- shell:header settings -->", {});
  assert.match(out, /class="shell-header__brand" href="\/"/);
  assert.match(out, /href="\/" data-canister-link>Dashboard</);
});

test("shared/ui holds no .js file", () => {
  assert.deepEqual(
    readdirSync(uiDir).filter((f) => f.endsWith(".js")),
    [],
  );
});

test("dist/ui holds exactly one .js per .ts module of shared/ui", () =>
  built({}, async (dir) => {
    const sources = readdirSync(uiDir).filter((f) => f.endsWith(".ts"));
    const expected = ["copy.js", "dialog.js", "html.js", "menu.js", "shell.js", "tabs.js", "theme.js"];
    assert.deepEqual(sources.map((f) => `${basename(f, extname(f))}.js`).sort(), expected);
    assert.deepEqual(readdirSync(join(dir, "ui")).sort(), expected);
    const mod = await import(pathToFileURL(join(dir, "ui", "shell.js")).href);
    const attrs = new Map([["href", "/sites"]]);
    const link = { getAttribute: (k) => attrs.get(k) ?? null, setAttribute: (k, v) => attrs.set(k, v) };
    const root = { querySelectorAll: (sel) => (sel === "a[data-canister-link]" ? [link] : []) };
    mod.carryCanister(root, "?canister=aaaaa-bbbbb-ccccc-ddddd-cai");
    assert.equal(attrs.get("href"), "/sites?canister=aaaaa-bbbbb-ccccc-ddddd-cai");
  }));

function markerPlugin(pattern, marker, counter) {
  return {
    name: "marker",
    setup(b) {
      counter.calls++;
      b.onLoad({ filter: pattern }, () => ({ contents: `console.log("${marker}")`, loader: "js" }));
    },
  };
}

function snapshot(dir) {
  const out = new Map();
  for (const f of ["dashboard.js", "settings.js"].map((n) => join(dir, n)))
    out.set(f.slice(dir.length), readFileSync(f, "utf8"));
  for (const f of readdirSync(join(dir, "ui")).sort()) out.set(`/ui/${f}`, readFileSync(join(dir, "ui", f), "utf8"));
  return out;
}

test("build passes plugins to every bundle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "app-build-"));
  try {
    const counter = { calls: 0 };
    const plugin = markerPlugin(/dashboard[\\/]main\.js$/, "plugin-marker-app", counter);
    await build(dir, {}, { plugins: [plugin] });
    assert.ok(readFileSync(join(dir, "dashboard.js"), "utf8").includes("plugin-marker-app"));
    assert.equal(counter.calls, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("empty plugins give the same output as no third argument", async () => {
  const a = mkdtempSync(join(tmpdir(), "app-build-"));
  const b = mkdtempSync(join(tmpdir(), "app-build-"));
  try {
    await build(a, {});
    await build(b, {}, { plugins: [] });
    assert.deepEqual(snapshot(b), snapshot(a));
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});
