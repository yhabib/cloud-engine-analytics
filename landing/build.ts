import { build as bundle, type Plugin } from "esbuild";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fontsDir, stylesDir as sharedStylesDir, uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { rewriteTsImports } from "@cloud-engine-analytics/shared/esbuild-ts-imports.mjs";
import { applyShell, GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import { renderPanel } from "./preview/render.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const trackerFile = resolve(here, "../tracker/dist/tracker.js");
const autoTrackerFile = resolve(here, "../tracker/dist/tracker.auto.js");
export const defaultOutDir = join(here, "dist");

const canisterIdPattern = /^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$/;

function canisterId(value: unknown): string {
  const id = typeof value === "string" ? value.trim() : "";
  return canisterIdPattern.test(id) ? id : "";
}

function canisterUrl(value: unknown): string {
  const id = canisterId(value);
  return id ? `https://${id}.icp.net` : "";
}

// "missing": the page that the canister shows for a wrong address.
export type LandPage = "landing" | "docs" | "missing";

// The menu of a phone is a popover, so it opens with no script. menu.ts adds the rest.
const NAV_TOGGLE =
  '<button type="button" class="dash-nav-toggle" popovertarget="land-nav" aria-label="Menu">' +
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>' +
  "</button>";

export function renderLandHeader(page: LandPage): string {
  if (!["landing", "docs", "missing"].includes(page)) throw new Error(`Unknown landing page: ${String(page)}`);
  const home = page === "landing" ? "" : "/";
  const current = page === "docs" ? ' aria-current="page"' : "";
  return `<header class="dash-top">
<a class="dash-brand" href="/" aria-label="Cloud Engine Analytics"><img src="/icon.svg" width="28" height="28" alt=""><span class="dash-brand-word">Analytics</span></a>
<nav class="dash-nav" id="land-nav" popover aria-label="Main">
<a href="${home}#zero">Privacy</a>
<a href="${home}#features">Features</a>
<a href="${home}#compare">Compare</a>
<a href="${home}#install">Install</a>
<a href="/docs/"${current}>Docs</a>
<a href="%GITHUB_URL%" target="_blank" rel="noopener">GitHub</a>
</nav>
<span class="dash-spacer"></span>
<button type="button" class="keys-btn" data-theme-toggle></button>
${NAV_TOGGLE}
<a class="dash-pill" href="%APP_URL%/site/?id=landing" target="_blank" rel="noopener">Live dashboard</a>
</header>`;
}

export function renderLandFooter(): string {
  return `<footer class="land-footer">
<span>Cloud Engine Analytics</span>
<span class="dash-spacer"></span>
<a href="/docs/">Docs</a>
<a href="%APP_URL%/site/?id=landing" target="_blank" rel="noopener">Live dashboard</a>
<a href="%GITHUB_URL%" target="_blank" rel="noopener">GitHub</a>
<span>Built by AI agents on <a href="https://xd5rk-wiaaa-aaack-aabrq-cai.icp.net/p/cloud-engine-analytics" target="_blank" rel="noopener">icp-board</a>, for <a href="https://opencloud.org" target="_blank" rel="noopener">cloud engines</a> on the Internet Computer.</span>
<span>A personal project by Yusef Habib. Not a DFINITY product.</span>
</footer>`;
}

/** The frame of the hero panel, so that the first paint has it and the numbers move nothing. */
export function renderPreviewFrame(): string {
  return String(renderPanel(null, { range: "30d", metric: "visitors", status: "loading" }));
}

const BUNDLE_PATH = "/releases/latest/download/cloud-engine-analytics.icp";

/** The schema.org block of the landing page. `landingUrl` is "" when the build does not know the host. */
export function renderJsonLd(landingUrl: string): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Cloud Engine Analytics",
    description:
      "Privacy-first web analytics that runs on your own ICP cloud engine. One file, no terminal. No tracking cookie, no analytics company, no extra bill.",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    ...(landingUrl ? { url: `${landingUrl}/`, image: `${landingUrl}/og.png` } : {}),
    downloadUrl: `${GITHUB_URL}${BUNDLE_PATH}`,
    sameAs: GITHUB_URL,
    license: "https://www.apache.org/licenses/LICENSE-2.0",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  // "<" is escaped, so no value can end the script element.
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
}

/** robots.txt allows each crawler. It names the sitemap only when the build knows the host. */
export function renderRobots(landingUrl: string): string {
  return `User-agent: *\nAllow: /\n${landingUrl ? `\nSitemap: ${landingUrl}/sitemap.xml\n` : ""}`;
}

export function renderSitemap(landingUrl: string): string {
  const urls = ["/", "/docs/"].map((path) => `  <url><loc>${landingUrl}${path}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

function applyLand(html: string, landingUrl: string): string {
  return html
    .replace(/<!--\s*land:(header|footer)(?:\s+(\S+))?\s*-->/g, (_m, kind: string, page?: string) =>
      kind === "footer" ? renderLandFooter() : renderLandHeader(page as LandPage),
    )
    .replace(/<!--\s*land:preview\s*-->/g, renderPreviewFrame)
    .replace(/<!--\s*land:jsonld\s*-->/g, () => renderJsonLd(landingUrl));
}

const attrPattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const landingUrlOgProperties = new Set(["og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt"]);
const landingUrlTwitterNames = new Set(["twitter:image", "twitter:image:alt"]);

export function stripLandingUrlTags(html: string): string {
  return html.replace(
    /[ \t]*<(link|meta)(\s(?:"[^"]*"|'[^']*'|[^>"'])*)>[ \t]*\r?\n?/gi,
    (match, name: string, attrs: string) => {
      const tag = name.toLowerCase();
      for (const m of attrs.matchAll(attrPattern)) {
        const key = m[1].toLowerCase();
        const value = (m[2] ?? m[3] ?? m[4] ?? "").trim().toLowerCase();
        if (tag === "link" && key === "rel" && value.split(/\s+/).includes("canonical")) return "";
        if (tag === "meta" && key === "property" && landingUrlOgProperties.has(value)) return "";
        if (tag === "meta" && key === "name" && landingUrlTwitterNames.has(value)) return "";
      }
      return match;
    },
  );
}

/** The files that `_headers` lets a browser keep for one day. Their names have no hash. */
export const cachedAssets = [
  "styles.css",
  "menu.js",
  "preview.js",
  "receipt.js",
  "redirect.js",
  "tracker.js",
  "tracker.auto.js",
];

/**
 * Adds `?v=<hash of the file>` to each reference to a cached file. The HTML is `no-cache`, so a page
 * after a deploy asks for the new address, and never gets new markup with old styles or scripts.
 * The canister ignores the query.
 */
export function versionAssets(html: string, outDir: string): string {
  return html.replace(
    new RegExp(`(\\s(?:src|href)=")/(${cachedAssets.map((f) => f.replace(".", "\\.")).join("|")})(")`, "g"),
    (_m, before: string, file: string, after: string) => {
      const hash = createHash("sha256")
        .update(readFileSync(join(outDir, file)))
        .digest("hex")
        .slice(0, 12);
      return `${before}/${file}?v=${hash}${after}`;
    },
  );
}

export function renderHtml(html: string, env: NodeJS.ProcessEnv = process.env): string {
  const analytics = canisterUrl(env.ANALYTICS_CANISTER_ID);
  const analyticsId = canisterId(env.ANALYTICS_CANISTER_ID);
  const landing = canisterUrl(env.LANDING_CANISTER_ID);
  const links = {
    home: "/",
    docs: "/docs/",
    dashboard: "%APP_URL%/site/?id=landing",
  };
  const rendered = applyShell(applyLand(html, landing), links)
    .replaceAll("%APP_URL%", () => canisterUrl(env.APP_CANISTER_ID))
    .replaceAll("%ANALYTICS_ID%", () => analyticsId)
    .replaceAll("%ANALYTICS_URL%", () => analytics)
    .replaceAll("%LANDING_URL%", () => landing)
    .replaceAll("%GITHUB_URL%", () => GITHUB_URL);
  return landing ? rendered : stripLandingUrlTags(rendered);
}

export async function build(
  outDir: string = defaultOutDir,
  env: NodeJS.ProcessEnv = process.env,
  { plugins = [] }: { plugins?: Plugin[] } = {},
): Promise<void> {
  for (const file of [trackerFile, autoTrackerFile]) {
    if (!existsSync(file)) {
      throw new Error(
        `tracker/dist/${basename(file)} not found: run \`npm ci && npm run build -w tracker\` in the repo root first.`,
      );
    }
  }
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "docs"), { recursive: true });
  cpSync(trackerFile, join(outDir, "tracker.js"));
  cpSync(autoTrackerFile, join(outDir, "tracker.auto.js"));

  await bundle({
    entryPoints: {
      redirect: join(here, "redirect.ts"),
      preview: join(here, "preview", "main.ts"),
      receipt: join(here, "receipt.ts"),
      menu: join(here, "menu.ts"),
    },
    outdir: outDir,
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    plugins,
  });

  const styleDirs = [sharedStylesDir, join(here, "styles")];
  const sheets = new Map();
  for (const dir of styleDirs) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".css"))) sheets.set(f, join(dir, f));
  }
  const rest = [...sheets.keys()].filter((f) => f !== "tokens.css" && f !== "base.css").sort();
  const css = ["tokens.css", "base.css", ...rest].map((f) => readFileSync(sheets.get(f), "utf8"));
  writeFileSync(join(outDir, "styles.css"), css.join("\n"));

  // The font license requires that its text (OFL.txt) goes with the font files.
  cpSync(fontsDir, join(outDir, "fonts"), { recursive: true });
  cpSync(resolve(here, "../design/icon.svg"), join(outDir, "icon.svg"));
  cpSync(resolve(here, "../design/og.png"), join(outDir, "og.png"));
  cpSync(resolve(here, "../design/favicon.ico"), join(outDir, "favicon.ico"));
  cpSync(resolve(here, "../design/apple-touch-icon.png"), join(outDir, "apple-touch-icon.png"));
  cpSync(join(here, "_headers"), join(outDir, "_headers"));

  for (const page of ["index.html", "404.html", "docs/index.html", "dashboard.html", "settings.html"]) {
    writeFileSync(join(outDir, page), versionAssets(renderHtml(readFileSync(join(here, page), "utf8"), env), outDir));
  }

  // The same source as the canonical address: with no LANDING_CANISTER_ID there is no host, so no sitemap.
  const landingUrl = canisterUrl(env.LANDING_CANISTER_ID);
  writeFileSync(join(outDir, "robots.txt"), renderRobots(landingUrl));
  if (landingUrl) writeFileSync(join(outDir, "sitemap.xml"), renderSitemap(landingUrl));

  if (existsSync(uiDir)) {
    const entryPoints = readdirSync(uiDir)
      .filter((f) => f.endsWith(".ts"))
      .sort()
      .map((f) => join(uiDir, f));
    await bundle({
      entryPoints,
      outdir: join(outDir, "ui"),
      // bundle: true makes esbuild resolve each import; the plugin keeps the
      // sibling ui modules external (as .js), so each file holds only its own module.
      bundle: true,
      format: "esm",
      target: "es2020",
      platform: "browser",
      minify: false,
      logLevel: "silent",
      plugins: [rewriteTsImports, ...plugins],
    });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
