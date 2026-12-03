import { build as bundle } from "esbuild";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { applyShell } from "../app/shell.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const trackerFile = resolve(here, "../tracker/dist/tracker.js");
export const defaultOutDir = join(here, "dist");

const canisterIdPattern = /^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$/;

function canisterId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  return canisterIdPattern.test(id) ? id : "";
}

function canisterUrl(value) {
  const id = canisterId(value);
  return id ? `https://${id}.icp.net` : "";
}

export function formatKb(bytes) {
  return (Math.ceil(bytes / 100) / 10).toFixed(1);
}

export function trackerKb(file = trackerFile) {
  return formatKb(gzipSync(readFileSync(file)).length);
}

export function renderHtml(html, env = process.env, { trackerKb = "" } = {}) {
  const analytics = canisterUrl(env.ANALYTICS_CANISTER_ID);
  const analyticsId = canisterId(env.ANALYTICS_CANISTER_ID);
  const landing = canisterUrl(env.LANDING_CANISTER_ID);
  return applyShell(html)
    .replaceAll("%ANALYTICS_ID%", () => analyticsId)
    .replaceAll("%ANALYTICS_URL%", () => analytics)
    .replaceAll("%LANDING_URL%", () => landing)
    .replaceAll("%TRACKER_KB%", () => trackerKb);
}

export async function build(outDir = defaultOutDir, env = process.env) {
  if (!existsSync(trackerFile)) {
    throw new Error(
      "tracker/dist/tracker.js not found: run `npm ci && npm run build` in tracker/ first.",
    );
  }
  const kb = trackerKb();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const html = readFileSync(join(here, "index.html"), "utf8");
  writeFileSync(join(outDir, "index.html"), renderHtml(html, env, { trackerKb: kb }));
  const docsFile = join(here, "docs", "index.html");
  if (existsSync(docsFile)) {
    mkdirSync(join(outDir, "docs"), { recursive: true });
    writeFileSync(join(outDir, "docs", "index.html"), renderHtml(readFileSync(docsFile, "utf8"), env, { trackerKb: kb }));
  }
  cpSync(trackerFile, join(outDir, "tracker.js"));

  await bundle({
    entryPoints: [join(here, "../app/dashboard/main.js")],
    outfile: join(outDir, "dashboard.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    nodePaths: [join(here, "node_modules")],
  });
  writeFileSync(join(outDir, "dashboard.html"), renderHtml(readFileSync(join(here, "dashboard.html"), "utf8"), env, { trackerKb: kb }));

  await bundle({
    entryPoints: [join(here, "..", "app", "settings", "main.js")],
    outfile: join(outDir, "settings.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    nodePaths: [join(here, "node_modules")],
  });
  writeFileSync(join(outDir, "settings.html"), renderHtml(readFileSync(join(here, "settings.html"), "utf8"), env, { trackerKb: kb }));

  await bundle({
    entryPoints: [join(here, "preview", "main.js")],
    outfile: join(outDir, "preview.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2020",
    platform: "browser",
    logLevel: "silent",
    nodePaths: [join(here, "node_modules")],
  });

  const styleDirs = [join(here, "../app/styles"), join(here, "styles")];
  const sheets = new Map();
  for (const dir of styleDirs) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".css"))) sheets.set(f, join(dir, f));
  }
  const rest = [...sheets.keys()].filter((f) => f !== "tokens.css" && f !== "base.css").sort();
  const css = ["tokens.css", "base.css", ...rest].map((f) => readFileSync(sheets.get(f), "utf8"));
  writeFileSync(join(outDir, "styles.css"), css.join("\n"));

  const fontsDir = join(here, "../app/fonts");
  mkdirSync(join(outDir, "fonts"), { recursive: true });
  for (const f of readdirSync(fontsDir).filter((f) => f.endsWith(".woff2"))) {
    cpSync(join(fontsDir, f), join(outDir, "fonts", f));
  }
  cpSync(join(here, "icon.svg"), join(outDir, "icon.svg"));

  const uiDir = join(here, "../app/ui");
  if (existsSync(uiDir)) {
    mkdirSync(join(outDir, "ui"), { recursive: true });
    for (const f of readdirSync(uiDir).filter((f) => f.endsWith(".js"))) {
      cpSync(join(uiDir, f), join(outDir, "ui", f));
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
