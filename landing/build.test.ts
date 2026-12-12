import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Plugin, PluginBuild } from "esbuild";
import { startTags as rawStartTags, visibleText } from "./html-helpers.mjs";
import { uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import {
  build,
  formatKb,
  renderHtml,
  renderLandFooter,
  openOutsideLinks,
  renderLandHeader,
  trackerFile,
  trackerKb,
} from "./build.ts";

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
  assert.equal(
    renderHtml("%ANALYTICS_ID%|%ANALYTICS_ID%", {
      ANALYTICS_CANISTER_ID: `  ${A}\n`,
    }),
    `${A}|${A}`,
  );
  assert.equal(
    renderHtml("?canister=%ANALYTICS_ID% %ANALYTICS_URL%", {
      ANALYTICS_CANISTER_ID: A,
    }),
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
      renderHtml("[%ANALYTICS_URL%][%LANDING_URL%]", {
        ANALYTICS_CANISTER_ID: v,
        LANDING_CANISTER_ID: v,
      }),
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
    assert.doesNotMatch(out, /%[A-Z_]+%/);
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
    assert.ok(existsSync(join(dir, "motion.js")));
    assert.ok(existsSync(join(dir, "receipt.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build copies fonts, icon and _headers and emits Switzer @font-face rules", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    for (const w of [400, 500, 600]) {
      const bytes = readFileSync(join(dir, "fonts", `switzer-${w}.woff2`));
      assert.ok(bytes.length > 0);
      assert.equal(bytes.subarray(0, 4).toString("latin1"), "wOF2");
    }
    assert.deepEqual(readFileSync(join(dir, "icon.svg")), readFileSync(new URL("../design/icon.svg", import.meta.url)));
    assert.match(readFileSync(join(dir, "_headers"), "utf8"), /^\/fonts\/\*\n  Cache-Control: public, max-age=\d+$/m);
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
      b.onLoad({ filter: pattern }, () => ({
        contents: `console.log("${marker}")`,
        loader: "js",
      }));
    },
  };
}

function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of ["redirect.js", "preview.js", "motion.js"].map((n) => join(dir, n)))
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
    assert.equal(counter.calls, 5);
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

test("renderLandHeader(landing) has the shared header without aria-current", () => {
  const out = renderLandHeader("landing");
  const tags = startTags(out);
  assert.equal(tags.filter((t) => t.name === "header" && t.attrs.class === "dash-top").length, 1);
  const hrefs = tags.filter((t) => t.name === "a").map((t) => t.attrs.href);
  assert.deepEqual(hrefs, [
    "/index.html",
    "#receipt",
    "#compare",
    "#features",
    "#install",
    "#cost",
    "/docs/index.html",
    "%GITHUB_URL%",
    "%APP_URL%/site/?id=landing",
  ]);
  assert.ok(!out.includes("aria-current"));
  assert.ok(tags.some((t) => t.name === "nav" && t.attrs["aria-label"] === "Main"));
  assert.ok(out.includes('<button type="button" class="keys-btn" data-theme-toggle></button>'));
  assert.match(out, /<a class="dash-pill" [^>]*>Live dashboard<\/a>/);
});

test("renderLandHeader(docs) links to the landing sections and marks Docs current", () => {
  const out = renderLandHeader("docs");
  const tags = startTags(out);
  const links = tags.filter((t) => t.name === "a");
  assert.deepEqual(
    links.map((t) => t.attrs.href),
    [
      "/index.html",
      "/index.html#receipt",
      "/index.html#compare",
      "/index.html#features",
      "/index.html#install",
      "/index.html#cost",
      "/docs/index.html",
      "%GITHUB_URL%",
      "%APP_URL%/site/?id=landing",
    ],
  );
  const current = tags.filter((t) => t.attrs["aria-current"] !== undefined);
  assert.equal(current.length, 1);
  assert.equal(current[0].attrs.href, "/docs/index.html");
  assert.equal(current[0].attrs["aria-current"], "page");
  assert.ok(out.includes('<button type="button" class="keys-btn" data-theme-toggle></button>'));
  const pill = links.find((t) => t.attrs.class === "dash-pill");
  assert.equal(pill?.attrs.href, "%APP_URL%/site/?id=landing");
  assert.match(out, /<a class="dash-pill" [^>]*>Live dashboard<\/a>/);
});

const openCloudUrl = "https://opencloud.org";
const boardPagePrefix = "https://xd5rk-wiaaa-aaack-aabrq-cai.icp.net/p/";
const boardUrl = `${boardPagePrefix}cloud-engine-analytics`;

test("renderLandFooter has the shared footer", () => {
  const out = renderLandFooter();
  const tags = startTags(out);
  assert.equal(tags.filter((t) => t.name === "footer" && t.attrs.class === "land-footer").length, 1);
  assert.deepEqual(
    tags.filter((t) => t.name === "a").map((t) => t.attrs.href),
    ["/docs/index.html", "%APP_URL%/site/?id=landing", "%GITHUB_URL%", openCloudUrl, boardUrl],
  );
  const text = visibleText(out);
  assert.ok(text.includes("Cloud Engine Analytics"));
  assert.ok(text.includes("Built for cloud engines on the Internet Computer"));
  assert.ok(text.includes("Built by AI agents on icp-board"));
});

test("built pages open links to other hosts in a new tab and keep same-host links in the tab", async () => {
  for (const env of [{}, { APP_CANISTER_ID: "bbbbb-ccccc-ddddd-eeeee-cai" }]) {
    const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
    try {
      await build(dir, env);
      for (const page of ["index.html", "docs/index.html"]) {
        const pageUrl = `https://${L}.icp.net/${page === "index.html" ? "" : page}`;
        const out = readFileSync(join(dir, page), "utf8");
        const newTab = new Set<string>();
        for (const { name, attrs } of startTags(out)) {
          const { href, rel, target } = attrs;
          if (name !== "a" || typeof href !== "string") continue;
          const label = `${page}: ${href}`;
          if (new URL(href, pageUrl).host !== new URL(pageUrl).host) {
            newTab.add(href);
            assert.equal(target, "_blank", label);
            assert.ok(typeof rel === "string" && rel.split(/\s+/).includes("noopener"), label);
          } else {
            assert.equal(target, undefined, label);
          }
        }
        assert.ok(newTab.has(openCloudUrl), page);
        assert.ok(newTab.has(boardUrl), page);
        assert.ok(newTab.has(GITHUB_URL), page);
        if ("APP_CANISTER_ID" in env)
          assert.ok(newTab.has("https://bbbbb-ccccc-ddddd-eeeee-cai.icp.net/site/?id=landing"));
        for (const href of newTab) {
          if (href.startsWith(openCloudUrl) || href.startsWith(boardPagePrefix)) {
            assert.ok(href === openCloudUrl || href === boardUrl, `${page}: ${href}`);
          }
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("openOutsideLinks adds target and rel to absolute links", () => {
  assert.equal(
    openOutsideLinks('<a href="https://a.org/x?y=1#z">a</a> <a class="c" href=\'http://b.org\'>b</a>'),
    '<a href="https://a.org/x?y=1#z" target="_blank" rel="noopener">a</a> <a class="c" href=\'http://b.org\' target="_blank" rel="noopener">b</a>',
  );
});

test("openOutsideLinks leaves relative and fragment links and other tags unchanged", () => {
  const html =
    '<a href="/docs/index.html">d</a><a href="#install">i</a><a href="?x=1">q</a><a name="n">n</a><link href="https://a.org"><abbr title="https://a.org">x</abbr>';
  assert.equal(openOutsideLinks(html), html);
});

test("openOutsideLinks merges into an existing rel and never writes noopener twice", () => {
  assert.equal(
    openOutsideLinks('<a rel="me" href="https://a.org">a</a>'),
    '<a rel="me noopener" href="https://a.org" target="_blank">a</a>',
  );
  const once = openOutsideLinks(
    '<a href="https://a.org" rel="noopener">a</a><a href="https://a.org" rel="noopener me" target="_self">b</a>',
  );
  assert.equal(
    once,
    '<a href="https://a.org" rel="noopener" target="_blank">a</a><a href="https://a.org" rel="noopener me" target="_blank">b</a>',
  );
  assert.equal(openOutsideLinks(once), once);
});

test("renderLandHeader throws for an unknown page", () => {
  assert.throws(() => renderLandHeader("nope" as "docs"), /Unknown landing page: nope/);
});

test("renderHtml replaces the land markers and fills their placeholders", () => {
  const html = "<!-- land:header landing -->|<!-- land:header docs -->|<!-- land:footer -->";
  const out = renderHtml(html, { APP_CANISTER_ID: L });
  assert.ok(!out.includes("land:"));
  assert.ok(!out.includes("%"));
  assert.ok(out.includes(`href="https://${L}.icp.net/site/?id=landing"`));
  assert.ok(out.includes(`href="${GITHUB_URL}"`));
  assert.throws(() => renderHtml("<!-- land:header nope -->", {}), /Unknown landing page/);
});

test("built styles.css keeps the shell header rules and drops the deleted ones", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    assert.ok(css.includes(".shell-header"));
    for (const gone of [".tabs__tab", ".hero__title", ".card__footer"]) {
      assert.ok(!css.includes(gone), `${gone} is still in styles.css`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build with LANDING_CANISTER_ID fills canonical and og URLs and copies design/og.png", async () => {
  const id = "aupzl-uqaaa-aaacm-aaajq-cai";
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { LANDING_CANISTER_ID: id });
    const out = readFileSync(join(dir, "index.html"), "utf8");
    const tags = startTags(out);
    const canonical = tags.find((t) => t.name === "link" && t.attrs.rel === "canonical");
    const ogUrl = tags.find((t) => t.name === "meta" && t.attrs.property === "og:url");
    const ogImage = tags.find((t) => t.name === "meta" && t.attrs.property === "og:image");
    assert.equal(canonical?.attrs.href, `https://${id}.icp.net/`);
    assert.equal(ogUrl?.attrs.content, `https://${id}.icp.net/`);
    assert.equal(ogImage?.attrs.content, `https://${id}.icp.net/og.png`);
    const ogPath = join(dir, "og.png");
    assert.ok(existsSync(ogPath), "dist/og.png missing");
    assert.ok(Buffer.from(readFileSync(ogPath)).equals(readFileSync(new URL("../design/og.png", import.meta.url))));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build without a valid LANDING_CANISTER_ID drops canonical and og URL/image tags", async () => {
  for (const env of [{}, { LANDING_CANISTER_ID: "not-a-valid-canister-id!" }]) {
    const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
    try {
      await build(dir, env);
      const out = readFileSync(join(dir, "index.html"), "utf8");
      const tags = startTags(out);
      assert.equal(
        tags.find((t) => t.name === "link" && t.attrs.rel === "canonical"),
        undefined,
      );
      for (const prop of ["og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt"]) {
        assert.equal(
          tags.find((t) => t.name === "meta" && t.attrs.property === prop),
          undefined,
          prop,
        );
      }
      assert.ok(tags.find((t) => t.name === "meta" && t.attrs.property === "og:title"));
      assert.ok(tags.find((t) => t.name === "meta" && t.attrs.property === "og:description"));
      assert.ok(tags.find((t) => t.name === "meta" && t.attrs.name === "twitter:card"));
      const headMatch = out.match(/<head>([\s\S]*?)<\/head>/i);
      assert.ok(headMatch, "missing <head>");
      assert.ok(!headMatch[1].includes("%"), "unexpected % in <head>");
      assert.doesNotMatch(out, /%[A-Z_]+%/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("renderHtml drops canonical and og URL/image tags without a valid LANDING_CANISTER_ID and keeps them with one", () => {
  const sample = [
    '<meta name="description" content="desc">',
    '<link rel="canonical" href="%LANDING_URL%/">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Cloud Engine Analytics">',
    '<meta property="og:title" content="Title">',
    '<meta property="og:description" content="desc">',
    '<meta property="og:url" content="%LANDING_URL%/">',
    '<meta property="og:image" content="%LANDING_URL%/og.png">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Alt">',
    '<meta name="twitter:card" content="summary_large_image">',
  ].join("\n");

  const withoutId = renderHtml(sample, {});
  assert.equal(
    withoutId,
    [
      '<meta name="description" content="desc">',
      '<meta property="og:type" content="website">',
      '<meta property="og:site_name" content="Cloud Engine Analytics">',
      '<meta property="og:title" content="Title">',
      '<meta property="og:description" content="desc">',
      '<meta name="twitter:card" content="summary_large_image">',
    ].join("\n"),
  );

  const withId = renderHtml(sample, { LANDING_CANISTER_ID: L });
  assert.ok(withId.includes(`<link rel="canonical" href="https://${L}.icp.net/">`));
  assert.ok(withId.includes(`<meta property="og:url" content="https://${L}.icp.net/">`));
  assert.ok(withId.includes(`<meta property="og:image" content="https://${L}.icp.net/og.png">`));
  assert.ok(withId.includes('<meta property="og:image:width" content="1200">'));
  assert.ok(withId.includes('<meta property="og:image:height" content="630">'));
  assert.ok(withId.includes('<meta property="og:image:alt" content="Alt">'));
});
