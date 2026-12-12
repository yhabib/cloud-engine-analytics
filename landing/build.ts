import { build as bundle, type Plugin } from "esbuild";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { fontsDir, stylesDir as sharedStylesDir, uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { rewriteTsImports } from "@cloud-engine-analytics/shared/esbuild-ts-imports.mjs";
import { applyShell, GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";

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

export function formatKb(bytes: number): string {
  return (Math.ceil(bytes / 100) / 10).toFixed(1);
}

export function trackerKb(file: string = trackerFile): string {
  return formatKb(gzipSync(readFileSync(file)).length);
}

export type LandPage = "landing" | "docs";

export function renderLandHeader(page: LandPage): string {
  if (page !== "landing" && page !== "docs") throw new Error(`Unknown landing page: ${String(page)}`);
  const home = page === "docs" ? "/index.html" : "";
  const current = page === "docs" ? ' aria-current="page"' : "";
  return `<header class="dash-top">
<a class="dash-brand" href="/index.html"><img src="/icon.svg" width="28" height="28" alt="">Analytics</a>
<nav class="dash-nav" aria-label="Main">
<a href="${home}#receipt">Privacy</a>
<a href="${home}#compare">Compare</a>
<a href="${home}#features">Features</a>
<a href="${home}#install">Install</a>
<a href="${home}#cost">Cost</a>
<a href="/docs/index.html"${current}>Docs</a>
<a href="%GITHUB_URL%">GitHub</a>
</nav>
<span class="dash-spacer"></span>
<button type="button" class="keys-btn" data-theme-toggle></button>
<a class="dash-pill" href="%APP_URL%/site/?id=landing">Live dashboard</a>
</header>`;
}

export function renderLandFooter(): string {
  return `<footer class="land-footer">
<span>Cloud Engine Analytics</span>
<span class="dash-spacer"></span>
<a href="/docs/index.html">Docs</a>
<a href="%APP_URL%/site/?id=landing">Dashboard</a>
<a href="%GITHUB_URL%">GitHub</a>
<span>Built for <a href="https://opencloud.org">cloud engines</a> on the Internet Computer</span>
<span>Built by AI agents on <a href="https://xd5rk-wiaaa-aaack-aabrq-cai.icp.net/p/cloud-engine-analytics">icp-board</a></span>
</footer>`;
}

function applyLand(html: string): string {
  return html.replace(/<!--\s*land:(header|footer)(?:\s+(\S+))?\s*-->/g, (_m, kind: string, page?: string) =>
    kind === "footer" ? renderLandFooter() : renderLandHeader(page as LandPage),
  );
}

const attrPattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function setAttr(attrs: string, name: string, value: string): string {
  const re = new RegExp(`(^|\\s)${name}(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+))?(?=\\s|$)`, "i");
  const next = `${name}="${value}"`;
  return re.test(attrs) ? attrs.replace(re, (_m, lead: string) => `${lead}${next}`) : `${attrs.trimEnd()} ${next}`;
}

// Opens each link with an absolute http(s) href in a new tab. All links of the landing site are
// relative, so an absolute one goes to another host.
export function openOutsideLinks(html: string): string {
  return html.replace(/<a(\s(?:"[^"]*"|'[^']*'|[^>"'])*)>/gi, (tag: string, attrs: string) => {
    let href: string | undefined;
    let rel = "";
    for (const m of attrs.matchAll(attrPattern)) {
      const key = m[1].toLowerCase();
      const value = m[2] ?? m[3] ?? m[4] ?? "";
      if (key === "href" && href === undefined) href = value;
      else if (key === "rel") rel = value;
    }
    if (href === undefined || !/^https?:\/\//i.test(href.trim())) return tag;
    const tokens = rel.split(/\s+/).filter(Boolean);
    if (!tokens.includes("noopener")) tokens.push("noopener");
    return `<a${setAttr(setAttr(attrs, "target", "_blank"), "rel", tokens.join(" "))}>`;
  });
}

const landingUrlOgProperties = new Set(["og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt"]);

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
      }
      return match;
    },
  );
}

export function renderHtml(
  html: string,
  env: NodeJS.ProcessEnv = process.env,
  { trackerKb = "" }: { trackerKb?: string } = {},
): string {
  const analytics = canisterUrl(env.ANALYTICS_CANISTER_ID);
  const analyticsId = canisterId(env.ANALYTICS_CANISTER_ID);
  const landing = canisterUrl(env.LANDING_CANISTER_ID);
  const links = {
    home: "/index.html",
    docs: "/docs/index.html",
    dashboard: "%APP_URL%/site/?id=landing",
  };
  const rendered = applyShell(applyLand(html), links)
    .replaceAll("%APP_URL%", () => canisterUrl(env.APP_CANISTER_ID))
    .replaceAll("%ANALYTICS_ID%", () => analyticsId)
    .replaceAll("%ANALYTICS_URL%", () => analytics)
    .replaceAll("%LANDING_URL%", () => landing)
    .replaceAll("%TRACKER_KB%", () => trackerKb)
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
  const kb = trackerKb();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const html = readFileSync(join(here, "index.html"), "utf8");
  writeFileSync(join(outDir, "index.html"), openOutsideLinks(renderHtml(html, env, { trackerKb: kb })));
  const docsFile = join(here, "docs", "index.html");
  if (existsSync(docsFile)) {
    mkdirSync(join(outDir, "docs"), { recursive: true });
    writeFileSync(
      join(outDir, "docs", "index.html"),
      openOutsideLinks(renderHtml(readFileSync(docsFile, "utf8"), env, { trackerKb: kb })),
    );
  }
  for (const page of ["dashboard.html", "settings.html"]) {
    writeFileSync(
      join(outDir, page),
      renderHtml(readFileSync(join(here, page), "utf8"), env, {
        trackerKb: kb,
      }),
    );
  }
  cpSync(trackerFile, join(outDir, "tracker.js"));
  cpSync(autoTrackerFile, join(outDir, "tracker.auto.js"));

  await bundle({
    entryPoints: [join(here, "redirect.ts")],
    outfile: join(outDir, "redirect.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    plugins,
  });

  await bundle({
    entryPoints: [join(here, "preview", "main.ts")],
    outfile: join(outDir, "preview.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    plugins,
  });

  await bundle({
    entryPoints: [join(here, "motion.ts")],
    outfile: join(outDir, "motion.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    plugins,
  });

  await bundle({
    entryPoints: [join(here, "receipt.ts")],
    outfile: join(outDir, "receipt.js"),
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

  mkdirSync(join(outDir, "fonts"), { recursive: true });
  for (const f of readdirSync(fontsDir).filter((f) => f.endsWith(".woff2"))) {
    cpSync(join(fontsDir, f), join(outDir, "fonts", f));
  }
  cpSync(resolve(here, "../design/icon.svg"), join(outDir, "icon.svg"));
  cpSync(resolve(here, "../design/og.png"), join(outDir, "og.png"));
  cpSync(join(here, "_headers"), join(outDir, "_headers"));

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
