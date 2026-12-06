import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

// Baseline on Vite is ~167 kB gzipped for index.html / site/index.html
// (@icp-sdk/core + @icp-sdk/auth ~83 kB, dashboard/world.js ~48 kB, rest ~36 kB;
// down from ~170 kB under esbuild). Keep headroom for upcoming Preact pages while
// catching accidental bundle regressions.
const MAX_JS_BYTES = 200 * 1024;
const MAX_CSS_BYTES = 30 * 1024;

function htmlFiles(dir, prefix = "") {
  return readdirSync(join(dir, prefix), { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) return htmlFiles(dir, rel);
      return entry.name.endsWith(".html") ? [rel] : [];
    });
}

function isLocal(ref) {
  return Boolean(ref) && !/^(?:[a-z]+:|\/\/)/i.test(ref);
}

function resolveRef(distDir, fromFile, ref) {
  const clean = ref.split(/[?#]/)[0];
  if (clean.startsWith("/")) return join(distDir, clean.slice(1));
  return resolve(dirname(fromFile), clean);
}

function collectJsImports(code) {
  const specs = [];
  const patterns = [
    /\b(?:import|export)\s+(?:[^"'`]*?\s+from\s+)?["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const match of code.matchAll(re)) specs.push(match[1]);
  }
  return specs;
}

function parsePageAssets(distDir, htmlFile) {
  const html = readFileSync(htmlFile, "utf8");
  const jsQueue = [];
  const cssFiles = new Set();

  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    if (isLocal(match[1])) jsQueue.push(resolveRef(distDir, htmlFile, match[1]));
  }
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = /\brel=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !isLocal(href)) continue;
    if (rel === "stylesheet") cssFiles.add(resolveRef(distDir, htmlFile, href));
    else if (rel === "modulepreload") jsQueue.push(resolveRef(distDir, htmlFile, href));
  }

  const jsFiles = new Set();
  while (jsQueue.length > 0) {
    const file = jsQueue.pop();
    if (jsFiles.has(file)) continue;
    if (!existsSync(file)) throw new Error(`missing JS asset referenced by ${htmlFile}: ${file}`);
    jsFiles.add(file);
    const code = readFileSync(file, "utf8");
    for (const spec of collectJsImports(code)) {
      if (isLocal(spec)) jsQueue.push(resolveRef(distDir, file, spec));
    }
  }

  for (const file of cssFiles) {
    if (!existsSync(file)) throw new Error(`missing CSS asset referenced by ${htmlFile}: ${file}`);
  }

  return { jsFiles, cssFiles };
}

function gzipSize(file) {
  return gzipSync(readFileSync(file)).length;
}

function fmtKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

const distArg = process.argv[2];
if (!distArg) {
  console.error("usage: node app/size-check.mjs <dist>");
  process.exit(2);
}

const distDir = resolve(distArg);
const pages = htmlFiles(distDir);
if (pages.length === 0) {
  console.error(`no HTML files found in ${distDir}`);
  process.exit(1);
}

const failures = [];
for (const page of pages) {
  const { jsFiles, cssFiles } = parsePageAssets(distDir, join(distDir, page));
  const jsBytes = [...jsFiles].reduce((sum, f) => sum + gzipSize(f), 0);
  const cssBytes = [...cssFiles].reduce((sum, f) => sum + gzipSize(f), 0);
  console.log(
    `${page}: JS ${fmtKb(jsBytes)} (max ${fmtKb(MAX_JS_BYTES)}), CSS ${fmtKb(cssBytes)} (max ${fmtKb(MAX_CSS_BYTES)})`,
  );
  if (jsBytes > MAX_JS_BYTES) {
    failures.push(`${page}: gzipped JS ${fmtKb(jsBytes)} exceeds ${fmtKb(MAX_JS_BYTES)}`);
  }
  if (cssBytes > MAX_CSS_BYTES) {
    failures.push(`${page}: gzipped CSS ${fmtKb(cssBytes)} exceeds ${fmtKb(MAX_CSS_BYTES)}`);
  }
}

if (failures.length > 0) {
  for (const msg of failures) console.error(`ERROR: ${msg}`);
  process.exit(1);
}
