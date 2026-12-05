import { build as bundle, transform } from "esbuild";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fontsDir, stylesDir as sharedStylesDir, uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { GITHUB_URL, applyShell } from "@cloud-engine-analytics/shared/shell.mjs";
import { rewriteTsImports } from "@cloud-engine-analytics/shared/esbuild-ts-imports.mjs";
import { CANISTER_ID_PATTERN } from "@cloud-engine-analytics/shared/canister-id-pattern.js";

const here = dirname(fileURLToPath(import.meta.url));
export const trackerFile = resolve(here, "../tracker/dist/tracker.js");
export const iconFile = resolve(here, "../design/icon.svg");
export const defaultOutDir = join(here, "dist");

// The dashboard is a single page app: these paths all get index.html. A site
// name is free text, so one wildcard rule covers /sites/<site>.
export const redirects = `/sites /index.html 200
/sites/ /index.html 200
/sites/* /index.html 200
`;

function canisterId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  return CANISTER_ID_PATTERN.test(id) ? id : "";
}

export function docsUrl(env = process.env) {
  const id = canisterId(env.LANDING_CANISTER_ID);
  return id ? `https://${id}.icp.net/docs/index.html` : `${GITHUB_URL}#readme`;
}

export function renderHtml(html, env = process.env) {
  const links = { home: "/", dashboard: "/", settings: "/settings/", docs: docsUrl(env) };
  return applyShell(html, links)
    .replaceAll("%ANALYTICS_ID%", () => canisterId(env.ANALYTICS_CANISTER_ID))
    .replaceAll("%DOCS_URL%", () => links.docs);
}

const bundleOptions = {
  bundle: true,
  format: "esm",
  minify: true,
  target: "es2020",
  platform: "browser",
  logLevel: "silent",
};

async function buildUi(outDir, plugins) {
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

export async function build(outDir = defaultOutDir, env = process.env, { plugins = [] } = {}) {
  if (!existsSync(trackerFile)) {
    throw new Error(
      "tracker/dist/tracker.js not found: run `npm ci && npm run build -w tracker` in the repo root first.",
    );
  }
  rmSync(outDir, { recursive: true, force: true });
  for (const d of ["settings", "site", "sites"]) mkdirSync(join(outDir, d), { recursive: true });

  const page = (name) => renderHtml(readFileSync(join(here, name), "utf8"), env);
  const dashboard = page("index.html");
  writeFileSync(join(outDir, "index.html"), dashboard);
  writeFileSync(join(outDir, "site", "index.html"), dashboard);
  writeFileSync(join(outDir, "sites", "index.html"), page("sites.html"));
  writeFileSync(join(outDir, "404.html"), page("404.html"));
  writeFileSync(join(outDir, "_redirects"), redirects);
  writeFileSync(join(outDir, "settings", "index.html"), page("settings.html"));

  await bundle({
    ...bundleOptions,
    entryPoints: [join(here, "dashboard/main.js")],
    outfile: join(outDir, "dashboard.js"),
    plugins,
  });
  await bundle({
    ...bundleOptions,
    entryPoints: [join(here, "settings/main.ts")],
    outfile: join(outDir, "settings.js"),
    plugins,
  });

  await bundle({
    ...bundleOptions,
    entryPoints: [join(here, "dashboard/sites-redirect.js")],
    outfile: join(outDir, "sites-redirect.js"),
    plugins,
  });

  const sheets = new Map();
  for (const dir of [sharedStylesDir, join(here, "styles")]) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".css"))) sheets.set(f, join(dir, f));
  }
  const rest = [...sheets.keys()].filter((f) => f !== "tokens.css" && f !== "base.css").sort();
  const css = ["tokens.css", "base.css", ...rest].map((f) => readFileSync(sheets.get(f), "utf8"));
  const styles = await transform(css.join("\n"), { loader: "css", minify: true, logLevel: "silent" });
  writeFileSync(join(outDir, "styles.css"), styles.code);

  mkdirSync(join(outDir, "fonts"), { recursive: true });
  for (const f of readdirSync(fontsDir).filter((f) => f.endsWith(".woff2"))) {
    cpSync(join(fontsDir, f), join(outDir, "fonts", f));
  }
  await buildUi(outDir, plugins);
  cpSync(iconFile, join(outDir, "icon.svg"));
  cpSync(trackerFile, join(outDir, "tracker.js"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
