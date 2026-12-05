import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Plugin, PluginBuild } from "esbuild";
import { startTags as rawStartTags } from "@cloud-engine-analytics/shared/html-helpers.mjs";
import { uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import { build, formatKb, renderHtml, trackerFile, trackerKb } from "./build.ts";

// startTags comes from an untyped .mjs file, so its attrs are inferred as {}; give them their real shape.
type Tag = { name: string; attrs: Record<string, string | true | undefined> };
const startTags = (html: string): Tag[] => rawStartTags(html) as Tag[];

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const L = "rrkah-fqaaa-aaaaa-aaaaq-cai";

test("replaces every occurrence of both placeholders", () => {
  const out = renderHtml("%ANALYTICS_URL% %LANDING_URL% %ANALYTICS_URL% %LANDING_URL%", {
    ANALYTICS_CANISTER_ID: A,
    LANDING_CANISTER_ID: ` ${L}\n`,
  });
  assert.equal(out, `https://${A}.icp.net https://${L}.icp.net https://${A}.icp.net https://${L}.icp.net`);
});

test("%ANALYTICS_ID% becomes the bare trimmed ID", () => {
  assert.equal(renderHtml("%ANALYTICS_ID%|%ANALYTICS_ID%", { ANALYTICS_CANISTER_ID: `  ${A}\n` }), `${A}|${A}`);
  assert.equal(
    renderHtml("?canister=%ANALYTICS_ID% %ANALYTICS_URL%", { ANALYTICS_CANISTER_ID: A }),
    `?canister=${A} https://${A}.icp.net`,
  );
});

test("missing, empty or invalid values become the empty string", () => {
  const bad = ["", "   ", "ABCDE-FGHIJ", "https://evil.example", '"><script>', "aaaaa", "aaaaa-bbbbbb", "aaaaa-1bbbb"];
  assert.equal(renderHtml("[%ANALYTICS_URL%][%LANDING_URL%]", {}), "[][]");
  assert.equal(renderHtml("[%ANALYTICS_ID%]", {}), "[]");
  for (const v of bad) assert.equal(renderHtml("[%ANALYTICS_ID%]", { ANALYTICS_CANISTER_ID: v }), "[]", v);
  for (const v of bad) {
    assert.equal(
      renderHtml("[%ANALYTICS_URL%][%LANDING_URL%]", { ANALYTICS_CANISTER_ID: v, LANDING_CANISTER_ID: v }),
      "[][]",
      v,
    );
  }
});

test("text without placeholders is unchanged", () => {
  const t = "<html>%OTHER% $& $1</html>";
  assert.equal(renderHtml(t, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L }), t);
});

test("build writes index.html with no placeholders left", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    const out = readFileSync(join(dir, "index.html"), "utf8");
    assert.ok(!out.includes("%ANALYTICS_URL%"));
    assert.ok(!out.includes("%LANDING_URL%"));
    assert.ok(!out.includes("%GITHUB_URL%"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build writes docs/index.html with both URLs filled", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    const tags = startTags(out);
    const tracker = tags.find((t) => t.name === "script" && t.attrs.src === "/tracker.js");
    assert.equal(tracker?.attrs["data-canister-url"], `https://${A}.icp.net`);
    assert.ok(!out.includes(`https://${L}.icp.net`));
    assert.ok(!out.includes("%"));
    const hrefs = tags.filter((t) => t.name === "a").map((t) => t.attrs.href);
    assert.ok(hrefs.includes("/index.html"));
    assert.ok(hrefs.includes("/docs/index.html"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with an empty env the docs tracker tag has an empty canister url", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    const tracker = startTags(out).find((t) => t.name === "script" && t.attrs.src === "/tracker.js");
    assert.equal(tracker?.attrs["data-canister-url"], "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build writes the redirect pages and no dashboard or settings bundles", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    for (const f of ["dashboard.html", "settings.html", "redirect.js"]) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    for (const f of ["dashboard.js", "settings.js"]) {
      assert.ok(!existsSync(join(dir, f)), f);
    }
    assert.ok(existsSync(join(dir, "preview.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build copies fonts and icon and emits Switzer @font-face rules", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    for (const w of [400, 500, 600]) {
      const bytes = readFileSync(join(dir, "fonts", `switzer-${w}.woff2`));
      assert.ok(bytes.length > 0);
      assert.equal(bytes.subarray(0, 4).toString("latin1"), "wOF2");
    }
    assert.deepEqual(readFileSync(join(dir, "icon.svg")), readFileSync(new URL("../design/icon.svg", import.meta.url)));
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    const fontFaces = css.match(/@font-face\s*{[^}]*}/g);
    assert.ok(fontFaces);
    const rules = fontFaces.filter((r) => /font-family:\s*"Switzer"/.test(r));
    assert.equal(rules.length, 3);
    for (const r of rules) {
      assert.match(r, /font-display:\s*swap/);
      assert.match(r, /url\("\/fonts\/switzer-(400|500|600)\.woff2"\)/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("formatKb rounds up to one decimal with 1 kB = 1000 bytes", () => {
  assert.equal(formatKb(1400), "1.4");
  assert.equal(formatKb(1401), "1.5");
  assert.equal(formatKb(999), "1.0");
  assert.equal(formatKb(1), "0.1");
  assert.equal(formatKb(1000), "1.0");
});

test("renderHtml replaces every %TRACKER_KB% and defaults to empty", () => {
  assert.equal(renderHtml("%TRACKER_KB% kB, %TRACKER_KB%", {}, { trackerKb: "1.4" }), "1.4 kB, 1.4");
  assert.equal(renderHtml("[%TRACKER_KB%]", {}), "[]");
  assert.equal(renderHtml("[%TRACKER_KB%]", {}, { trackerKb: "$&" }), "[$&]");
});

test("build computes the tracker size from the built file and leaves no placeholder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-kb-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A });
    const kb = formatKb(gzipSync(readFileSync(join(dir, "tracker.js"))).length);
    assert.equal(kb, trackerKb());
    assert.equal(trackerKb(trackerFile), kb);
    assert.equal(renderHtml("%TRACKER_KB%", {}, { trackerKb: trackerKb() }), kb);
    for (const f of ["index.html", "docs/index.html"]) {
      if (existsSync(join(dir, f))) assert.ok(!readFileSync(join(dir, f), "utf8").includes("%TRACKER_KB%"), f);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("renderHtml fills placeholders in the header", () => {
  const id = "aaaaa-bbbbb-ccccc-ddddd-cai";
  const out = renderHtml("<!-- shell:header docs -->", { APP_CANISTER_ID: id });
  assert.ok(out.includes(`href="https://${id}.icp.net/site/?id=landing"`));
  assert.ok(!out.includes("%"));
  assert.ok(renderHtml("<!-- shell:header docs -->", {}).includes('href="/site/?id=landing"'));
});

test("%APP_URL% comes from APP_CANISTER_ID, empty when unset or invalid", () => {
  assert.equal(
    renderHtml("%APP_URL%|%APP_URL%", { APP_CANISTER_ID: ` ${L}\n` }),
    `https://${L}.icp.net|https://${L}.icp.net`,
  );
  assert.equal(renderHtml("[%APP_URL%]", {}), "[]");
  assert.equal(renderHtml("[%APP_URL%]", { APP_CANISTER_ID: "nope" }), "[]");
});

test("%GITHUB_URL% becomes the repository URL", () => {
  assert.equal(renderHtml("%GITHUB_URL%|%GITHUB_URL%", {}), `${GITHUB_URL}|${GITHUB_URL}`);
});

test("dist/ui holds one .js per source in shared/ui and no .ts", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    const expected = readdirSync(uiDir)
      .filter((f) => f.endsWith(".ts"))
      .map((f) => `${basename(f, extname(f))}.js`)
      .sort();
    assert.deepEqual(readdirSync(join(dir, "ui")).sort(), expected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function markerPlugin(pattern: RegExp, marker: string, counter: { calls: number }): Plugin {
  return {
    name: "marker",
    setup(b: PluginBuild) {
      counter.calls++;
      b.onLoad({ filter: pattern }, () => ({ contents: `console.log("${marker}")`, loader: "js" }));
    },
  };
}

function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of ["redirect.js", "preview.js"].map((n) => join(dir, n)))
    out.set(f.slice(dir.length), readFileSync(f, "utf8"));
  for (const f of readdirSync(join(dir, "ui")).sort()) out.set(`/ui/${f}`, readFileSync(join(dir, "ui", f), "utf8"));
  return out;
}

test("build passes plugins to every bundle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    const counter = { calls: 0 };
    const plugin = markerPlugin(/redirect\.ts$/, "plugin-marker-landing", counter);
    await build(dir, {}, { plugins: [plugin] });
    assert.ok(readFileSync(join(dir, "redirect.js"), "utf8").includes("plugin-marker-landing"));
    assert.equal(counter.calls, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("empty plugins give the same output as no third argument", async () => {
  const a = mkdtempSync(join(tmpdir(), "landing-build-"));
  const b = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(a, {});
    await build(b, {}, { plugins: [] });
    assert.deepEqual(snapshot(b), snapshot(a));
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});
