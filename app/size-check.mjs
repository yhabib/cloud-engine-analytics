import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Baseline on Vite is ~141.4 kB gzipped start JS for site/index.html (the largest page:
// shared runtime + @icp-sdk/core ~95 kB, site entry ~46 kB), with WorldMap + world.ts
// loaded lazily (~40.9 kB gzipped; ~188.1 kB total). The start JS limit catches
// accidental bundle regressions; the start JS limit is 150 kB and the total JS limit is 223 kB (the install guide of a site with no data is a lazy chunk, so the start JS does not pay for it; the filter menu, the system theme default, the share picture, the command palette, the channel lists, the Conversions panel, the "What changed" strip and the shape memory of the loading frames the owner setup steps, the setup code and invite methods of the client, and the frame without the strip and the change line took the room).
const MAX_JS_BYTES = 150 * 1024;
const MAX_TOTAL_JS_BYTES = 223 * 1024;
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

export function collectJsImports(code) {
  const staticImports = [];
  const dynamicImports = [];
  const staticPatterns = [
    /(?<![.$\w])(?:import|export)(?:\s*\*(?:\s*\bas\s+[$\w]+)?|\s*\{[^}]*\}|\s+[$\w]+(?:\s*,\s*(?:\*\s*\bas\s+[$\w]+|\{[^}]*\}))?)\s*\bfrom\s*["']([^"']+)["']/g,
    /(?<![.$\w])import\s*["']([^"']+)["']/g,
  ];
  for (const re of staticPatterns) {
    for (const match of code.matchAll(re)) staticImports.push(match[1]);
  }
  const dynamicPattern = /(?<![.$\w])import\s*\(\s*(?:["']([^"']+)["']|`([^`$]+)`)\s*\)/g;
  for (const match of code.matchAll(dynamicPattern)) dynamicImports.push(match[1] ?? match[2]);
  return { staticImports, dynamicImports };
}

export function parsePageAssets(distDir, htmlFile) {
  const html = readFileSync(htmlFile, "utf8");
  const startQueue = [];
  const lazyQueue = [];
  const cssFiles = new Set();

  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    if (isLocal(match[1])) startQueue.push(resolveRef(distDir, htmlFile, match[1]));
  }
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = /\brel=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !isLocal(href)) continue;
    if (rel === "stylesheet") cssFiles.add(resolveRef(distDir, htmlFile, href));
    else if (rel === "modulepreload") startQueue.push(resolveRef(distDir, htmlFile, href));
  }

  const jsFiles = new Set();
  while (startQueue.length > 0) {
    const file = startQueue.pop();
    if (jsFiles.has(file)) continue;
    if (!existsSync(file)) throw new Error(`missing JS asset referenced by ${htmlFile}: ${file}`);
    jsFiles.add(file);
    const code = readFileSync(file, "utf8");
    const { staticImports, dynamicImports } = collectJsImports(code);
    for (const spec of staticImports) {
      if (isLocal(spec)) startQueue.push(resolveRef(distDir, file, spec));
    }
    for (const spec of dynamicImports) {
      if (isLocal(spec)) lazyQueue.push(resolveRef(distDir, file, spec));
    }
  }

  const lazyJsFiles = new Set();
  while (lazyQueue.length > 0) {
    const file = lazyQueue.pop();
    if (jsFiles.has(file) || lazyJsFiles.has(file)) continue;
    if (!existsSync(file)) throw new Error(`missing lazy JS asset referenced by ${htmlFile}: ${file}`);
    lazyJsFiles.add(file);
    const code = readFileSync(file, "utf8");
    const { staticImports, dynamicImports } = collectJsImports(code);
    for (const spec of [...staticImports, ...dynamicImports]) {
      if (isLocal(spec)) lazyQueue.push(resolveRef(distDir, file, spec));
    }
  }

  for (const file of cssFiles) {
    if (!existsSync(file)) throw new Error(`missing CSS asset referenced by ${htmlFile}: ${file}`);
  }

  return { jsFiles, lazyJsFiles, cssFiles };
}

function gzipSize(file) {
  return gzipSync(readFileSync(file)).length;
}

function fmtKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

function main() {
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
    const { jsFiles, lazyJsFiles, cssFiles } = parsePageAssets(distDir, join(distDir, page));
    const jsBytes = [...jsFiles].reduce((sum, f) => sum + gzipSize(f), 0);
    const lazyChunks = [...lazyJsFiles]
      .map((f) => ({ path: relative(distDir, f), bytes: gzipSize(f) }))
      .sort((a, b) => a.path.localeCompare(b.path));
    const lazyJsBytes = lazyChunks.reduce((sum, c) => sum + c.bytes, 0);
    const totalJsBytes = jsBytes + lazyJsBytes;
    const cssBytes = [...cssFiles].reduce((sum, f) => sum + gzipSize(f), 0);
    const lazySummary =
      lazyChunks.length > 0
        ? `, lazy JS ${fmtKb(lazyJsBytes)} (total ${fmtKb(totalJsBytes)}, max ${fmtKb(MAX_TOTAL_JS_BYTES)})`
        : "";
    console.log(
      `${page}: JS ${fmtKb(jsBytes)} (max ${fmtKb(MAX_JS_BYTES)})${lazySummary}, CSS ${fmtKb(cssBytes)} (max ${fmtKb(MAX_CSS_BYTES)})`,
    );
    for (const chunk of lazyChunks) {
      console.log(`  lazy: ${chunk.path} ${fmtKb(chunk.bytes)}`);
    }
    if (jsBytes > MAX_JS_BYTES) {
      failures.push(`${page}: gzipped start JS ${fmtKb(jsBytes)} exceeds ${fmtKb(MAX_JS_BYTES)}`);
    }
    if (totalJsBytes > MAX_TOTAL_JS_BYTES) {
      failures.push(`${page}: gzipped total JS ${fmtKb(totalJsBytes)} exceeds ${fmtKb(MAX_TOTAL_JS_BYTES)}`);
    }
    if (cssBytes > MAX_CSS_BYTES) {
      failures.push(`${page}: gzipped CSS ${fmtKb(cssBytes)} exceeds ${fmtKb(MAX_CSS_BYTES)}`);
    }
  }

  if (failures.length > 0) {
    for (const msg of failures) console.error(`ERROR: ${msg}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
