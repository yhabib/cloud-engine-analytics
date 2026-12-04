import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transform } from "esbuild";
import { build, renderHtml } from "./build.mjs";
import { GITHUB_URL } from "./shell.mjs";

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
    for (const f of ["index.html", "settings/index.html", "dashboard.js", "settings.js", "styles.css", "icon.svg", "tracker.js", "ui/theme.js", "ui/shell.js"]) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    assert.deepEqual(readdirSync(join(dir, "fonts")).sort(), ["switzer-400.woff2", "switzer-500.woff2", "switzer-600.woff2"]);
    for (const f of ["dashboard.html", "settings.html"]) assert.ok(!existsSync(join(dir, f)), f);
  }));

test("tracker.js and icon.svg are copies of their sources", () =>
  built({}, (dir) => {
    assert.ok(readFileSync(join(dir, "tracker.js")).equals(read("../tracker/dist/tracker.js")));
    assert.ok(readFileSync(join(dir, "icon.svg")).equals(read("../design/icon.svg")));
  }));

const styleSources = () => {
  const dir = new URL("./styles/", import.meta.url);
  const rest = readdirSync(dir).filter((f) => f.endsWith(".css") && f !== "tokens.css" && f !== "base.css").sort();
  return ["tokens.css", "base.css", ...rest].map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
};

test("styles.css is the minified sources: tokens, then base, then the rest sorted", () =>
  built({}, async (dir) => {
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    assert.equal(css, (await transform(styleSources(), { loader: "css", minify: true })).code);
    assert.ok(css.startsWith(":root{"));
    assert.ok(css.indexOf(".button{") >= 0 && css.indexOf(".button{") < css.indexOf(".tabs__list{"));
  }));

test("styles.css is minified", () =>
  built({}, (dir) => {
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    assert.ok(Buffer.byteLength(css) < Buffer.byteLength(styleSources()));
    assert.ok(!css.includes("/*"));
    assert.ok(!/^ {2}/m.test(css));
  }));

test("styles.css keeps the Switzer @font-face rules", () =>
  built({}, (dir) => {
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    const faces = (css.match(/@font-face\{[^}]*\}/g) ?? []).filter((rule) => rule.includes("Switzer"));
    assert.equal(faces.length, 3);
    for (const w of [400, 500, 600]) {
      const url = new RegExp(`url\\((["']?)/fonts/switzer-${w}\\.woff2\\1\\)`);
      const face = faces.find((rule) => url.test(rule));
      assert.ok(face, `switzer-${w}`);
      assert.match(face, /[;{]font-display:swap[;}]/, `switzer-${w} font-display`);
    }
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

test("the header links home and dashboard to /sites", () => {
  const out = renderHtml("<!-- shell:header settings -->", {});
  assert.match(out, /class="shell-header__brand" href="\/sites"/);
  assert.match(out, /href="\/sites" data-canister-link>Dashboard</);
});
