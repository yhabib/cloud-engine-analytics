import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, sep } from "node:path";
import type { Plugin, PluginBuild } from "esbuild";
import { startTags as rawStartTags, visibleText } from "./html-helpers.mjs";
import { uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import { build, cachedAssets, renderHtml, renderLandFooter, renderLandHeader } from "./build.ts";
import { createHash } from "node:crypto";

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
    const tracker = tags.find((t) => t.name === "script" && String(t.attrs.src).startsWith("/tracker.auto.js?v="));
    assert.equal(tracker?.attrs["data-canister-url"], `https://${A}.icp.net`);
    // The landing host is only in the head: the canonical link and the share tags.
    assert.ok(!out.slice(out.indexOf("</head>")).includes(`https://${L}.icp.net`));
    assert.equal(
      tags.find((t) => t.name === "link" && t.attrs.rel === "canonical")?.attrs.href,
      `https://${L}.icp.net/docs/`,
    );
    const og = (p: string) => tags.find((t) => t.name === "meta" && t.attrs.property === p)?.attrs.content;
    assert.equal(og("og:url"), `https://${L}.icp.net/docs/`);
    assert.equal(og("og:image"), `https://${L}.icp.net/og.png`);
    assert.doesNotMatch(out, /%[A-Z_]+%/);
    const hrefs = tags.filter((t) => t.name === "a").map((t) => t.attrs.href);
    assert.ok(hrefs.includes("/"));
    assert.ok(hrefs.includes("/docs/"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with an empty env the docs tracker tag has an empty canister url", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    const tracker = startTags(out).find(
      (t) => t.name === "script" && String(t.attrs.src).startsWith("/tracker.auto.js?v="),
    );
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
    assert.ok(existsSync(join(dir, "receipt.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build copies fonts with their license, icon and _headers and emits Inter @font-face rules", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    for (const w of [400, 500, 600]) {
      const bytes = readFileSync(join(dir, "fonts", `inter-${w}.woff2`));
      assert.ok(bytes.length > 0);
      assert.equal(bytes.subarray(0, 4).toString("latin1"), "wOF2");
    }
    assert.match(readFileSync(join(dir, "fonts", "OFL.txt"), "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/);
    assert.deepEqual(readFileSync(join(dir, "icon.svg")), readFileSync(new URL("../design/icon.svg", import.meta.url)));
    assert.match(readFileSync(join(dir, "_headers"), "utf8"), /^\/fonts\/\*\n  Cache-Control: public, max-age=\d+$/m);
    assert.deepEqual(readFileSync(join(dir, "_headers")), readFileSync(new URL("./_headers", import.meta.url)));
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    const fontFaces = css.match(/@font-face\s*{[^}]*}/g);
    assert.ok(fontFaces);
    const rules = fontFaces.filter((r) => /font-family:\s*"Inter"/.test(r));
    assert.equal(rules.length, 3);
    for (const r of rules) {
      assert.match(r, /font-display:\s*swap/);
      assert.match(r, /url\("\/fonts\/inter-(400|500|600)\.woff2"\)/);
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
  for (const f of ["redirect.js", "menu.js", "preview.js", "receipt.js"].map((n) => join(dir, n)))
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
    assert.equal(counter.calls, 2);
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
    "/",
    "#zero",
    "#features",
    "#compare",
    "#install",
    "/docs/",
    "%GITHUB_URL%",
    "%APP_URL%/site/?id=landing",
  ]);
  assert.ok(!out.includes("aria-current"));
  assert.ok(tags.some((t) => t.name === "nav" && t.attrs["aria-label"] === "Main"));
  assert.ok(out.includes('<button type="button" class="keys-btn" data-theme-toggle></button>'));
  assert.match(out, /<a class="dash-pill" [^>]*>Live dashboard<\/a>/);
  const brand = tags.find((t) => t.attrs.class === "dash-brand");
  assert.equal(brand?.attrs["aria-label"], "Cloud Engine Analytics");
  // The menu opens with no script: the button names the nav, and the nav is a popover.
  const toggle = tags.find((t) => t.attrs.class === "dash-nav-toggle");
  assert.equal(toggle?.attrs["aria-label"], "Menu");
  const nav = tags.find((t) => t.name === "nav");
  assert.notEqual(nav?.attrs.popover, undefined);
  assert.equal(toggle?.attrs.popovertarget, nav?.attrs.id);
});

test("renderLandHeader(docs) links to the landing sections and marks Docs current", () => {
  const out = renderLandHeader("docs");
  const tags = startTags(out);
  const links = tags.filter((t) => t.name === "a");
  assert.deepEqual(
    links.map((t) => t.attrs.href),
    ["/", "/#zero", "/#features", "/#compare", "/#install", "/docs/", "%GITHUB_URL%", "%APP_URL%/site/?id=landing"],
  );
  const current = tags.filter((t) => t.attrs["aria-current"] !== undefined);
  assert.equal(current.length, 1);
  assert.equal(current[0].attrs.href, "/docs/");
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
    ["/docs/", "%APP_URL%/site/?id=landing", "%GITHUB_URL%", boardUrl, openCloudUrl],
  );
  const text = visibleText(out);
  assert.ok(text.includes("Cloud Engine Analytics"));
  assert.ok(text.includes("Live dashboard"));
  assert.ok(
    out
      .replace(/<[^>]+>/g, "")
      .includes("Built by AI agents on icp-board, for cloud engines on the Internet Computer."),
  );
  assert.ok(visibleText(renderLandFooter()).includes("A personal project by Yusef Habib. Not a DFINITY product."));
});

test("built pages open links to other hosts in a new tab and keep same-host links in the tab", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { APP_CANISTER_ID: "bbbbb-ccccc-ddddd-eeeee-cai" });
    for (const page of ["index.html", "404.html", "docs/index.html"]) {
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
    '<meta name="twitter:image" content="%LANDING_URL%/og.png">',
    '<meta name="twitter:image:alt" content="Alt">',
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
  assert.ok(withId.includes(`<meta name="twitter:image" content="https://${L}.icp.net/og.png">`));
  assert.ok(withId.includes('<meta name="twitter:image:alt" content="Alt">'));
});

test("build writes robots.txt and sitemap.xml with the host of the canonical address", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    const canonical = startTags(readFileSync(join(dir, "index.html"), "utf8")).find(
      (t) => t.name === "link" && t.attrs.rel === "canonical",
    )?.attrs.href;
    assert.equal(canonical, `https://${L}.icp.net/`);
    assert.equal(
      readFileSync(join(dir, "robots.txt"), "utf8"),
      `User-agent: *\nAllow: /\n\nSitemap: ${canonical}sitemap.xml\n`,
    );
    const sitemap = readFileSync(join(dir, "sitemap.xml"), "utf8");
    assert.ok(
      sitemap.startsWith(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ),
    );
    assert.deepEqual(
      [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]),
      [canonical, `${canonical}docs/`],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with no landing host the build allows all crawlers and writes no sitemap", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { LANDING_CANISTER_ID: "not an id" });
    assert.equal(readFileSync(join(dir, "robots.txt"), "utf8"), "User-agent: *\nAllow: /\n");
    assert.ok(!existsSync(join(dir, "sitemap.xml")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the built landing page has one JSON-LD block that describes the software", async () => {
  for (const env of [{ LANDING_CANISTER_ID: L }, {}]) {
    const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
    try {
      await build(dir, env);
      const out = readFileSync(join(dir, "index.html"), "utf8");
      const blocks = [...out.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      assert.equal(blocks.length, 1);
      assert.ok(!blocks[0][1].includes("<"));
      const data = JSON.parse(blocks[0][1]);
      assert.equal(data["@context"], "https://schema.org");
      assert.equal(data["@type"], "SoftwareApplication");
      assert.equal(data.name, "Cloud Engine Analytics");
      assert.equal(
        data.description,
        startTags(out).find((t) => t.name === "meta" && t.attrs.name === "description")?.attrs.content,
      );
      assert.equal(data.applicationCategory, "BusinessApplication");
      assert.deepEqual(data.offers, { "@type": "Offer", price: "0", priceCurrency: "USD" });
      assert.equal(data.license, "https://www.apache.org/licenses/LICENSE-2.0");
      assert.equal(data.sameAs, "https://github.com/yhabib/cloud-engine-analytics");
      assert.equal(data.downloadUrl, `${data.sameAs}/releases/latest/download/cloud-engine-analytics.icp`);
      assert.equal(data.url, "LANDING_CANISTER_ID" in env ? `https://${L}.icp.net/` : undefined);
      assert.ok(!readFileSync(join(dir, "docs", "index.html"), "utf8").includes("application/ld+json"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("_headers: one day of cache for the files with no hash, no-cache for HTML, one Cache-Control for each file", async () => {
  // The canister matches the asset key. "*" matches any text, "/" included. All matching blocks apply.
  const blocks = readFileSync(new URL("./_headers", import.meta.url), "utf8")
    .split(/\n(?=\S)/)
    .filter((b) => b.startsWith("/"))
    .map((b) => {
      const [pattern, ...lines] = b.split("\n");
      const source = pattern
        .trim()
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
      const values = lines.flatMap((l) => l.match(/^\s+Cache-Control:\s*(.+?)\s*$/i)?.[1] ?? []);
      return { match: new RegExp(`^${source.join(".*")}$`), values };
    });
  const headersFor = (key: string): { "cache-control"?: string } => {
    const values = blocks.filter((b) => b.match.test(key)).flatMap((b) => b.values);
    return values.length ? { "cache-control": values.join(", ") } : {};
  };
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { LANDING_CANISTER_ID: L });
    const day = "public, max-age=86400, stale-while-revalidate=604800";
    const unversioned = "public, max-age=86400";
    const cache = (key: string): string | undefined => headersFor(key)["cache-control"];
    for (const f of [
      "styles.css",
      "menu.js",
      "preview.js",
      "receipt.js",
      "redirect.js",
      "icon.svg",
      "og.png",
      "favicon.ico",
      "apple-touch-icon.png",
      "tracker.js",
      "tracker.auto.js",
    ]) {
      assert.ok(existsSync(join(dir, f)), f);
      assert.equal(cache(`/${f}`), day, f);
    }
    // A cached script or style has a hash of the file in each address, so new HTML never loads an old file.
    const hashOf = (f: string): string =>
      createHash("sha256")
        .update(readFileSync(join(dir, f)))
        .digest("hex")
        .slice(0, 12);
    let versioned = 0;
    for (const page of ["index.html", "404.html", "docs/index.html", "dashboard.html", "settings.html"]) {
      for (const t of startTags(readFileSync(join(dir, page), "utf8"))) {
        const ref =
          t.name === "script"
            ? t.attrs.src
            : t.name === "link" && t.attrs.rel === "stylesheet"
              ? t.attrs.href
              : undefined;
        if (typeof ref !== "string") continue;
        const [path, query] = ref.split("?");
        const value = cache(path);
        if (path.startsWith("/ui/")) {
          assert.equal(value, unversioned, ref);
          assert.equal(query, undefined, ref);
        } else {
          assert.equal(value, day, ref);
          assert.equal(query, `v=${hashOf(path.slice(1))}`, `${page}: ${ref}`);
          versioned += 1;
        }
      }
    }
    assert.equal(versioned, 14);
    for (const f of cachedAssets) assert.equal(cache(`/${f}`), day, f);
    for (const f of ["ui/copy.js", "ui/html.js", "ui/theme.js"]) {
      assert.ok(existsSync(join(dir, f)), f);
      assert.equal(cache(`/${f}`), unversioned, f);
    }
    for (const f of ["index.html", "404.html", "docs/index.html", "dashboard.html", "settings.html"])
      assert.equal(cache(`/${f}`), "no-cache", f);
    assert.equal(cache("/fonts/inter-400.woff2"), "public, max-age=604800");
    // Values of the same header join with a comma, so two matching blocks give a wrong value.
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      const value = cache(`/${f.split(sep).join("/")}`);
      if (value !== undefined)
        assert.ok(["no-cache", day, unversioned, "public, max-age=604800"].includes(value), `${f}: ${value}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("404.html, the page for a wrong address, has one h1 and links to the home page and the docs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(dir);
    const html = readFileSync(join(dir, "404.html"), "utf8");
    assert.equal(html.match(/<h1/g)?.length, 1);
    assert.match(html, /<title>Page not found: /);
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    assert.match(main, /href="\/"/);
    assert.match(main, /href="\/docs\/"/);
    // The anchors of the header are on the home page, not here.
    assert.doesNotMatch(html, /href="#/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
