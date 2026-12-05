import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

// Contents of every <script type="module"> without a src attribute.
function inlineModules(html) {
  const out = [];
  const re = /<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script\s*>/gi;
  for (const m of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(re)) {
    const attrs = m[1];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    if (!/\btype\s*=\s*["']?module["']?/i.test(attrs)) continue;
    out.push(m[2]);
  }
  return out;
}

/**
 * Every import specifier (static, `export ... from`, dynamic with a string
 * literal) of a piece of JavaScript, as parsed by esbuild.
 * @param {typeof import("esbuild")} esbuild
 * @param {string} code
 * @returns {string[]}
 */
export function importSpecifiers(esbuild, code) {
  const r = esbuild.buildSync({
    stdin: { contents: code, loader: "js" },
    bundle: false,
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  return Object.values(r.metafile.outputs).flatMap((o) => o.imports.map((i) => i.path));
}

/**
 * Check the import graph of a build output folder. Returns the problems found,
 * each naming the file and the specifier; an empty list means all is well.
 * @param {typeof import("esbuild")} esbuild
 * @param {string} outDir
 * @returns {string[]}
 */
export function checkImports(esbuild, outDir) {
  const root = resolve(outDir);
  const problems = [];
  const check = (label, baseDir, code) => {
    for (const spec of importSpecifiers(esbuild, code)) {
      if (spec.endsWith(".ts")) {
        problems.push(`${label}: import of "${spec}" ends in .ts`);
        continue;
      }
      let target;
      if (spec.startsWith("./") || spec.startsWith("../")) target = resolve(baseDir, spec);
      else if (spec.startsWith("/") && !spec.startsWith("//")) target = join(root, spec);
      else continue;
      const clean = target.split(/[?#]/)[0];
      const inside = clean === root || clean.startsWith(root + sep);
      if (!inside || !existsSync(clean) || !statSync(clean).isFile()) {
        problems.push(`${label}: import of "${spec}" points to a file that is not in the build output`);
      }
    }
  };
  for (const file of walk(root)) {
    const label = relative(root, file).split(sep).join(posix.sep);
    if (file.endsWith(".js")) check(label, dirname(file), readFileSync(file, "utf8"));
    else if (file.endsWith(".html")) {
      inlineModules(readFileSync(file, "utf8")).forEach((code, i) =>
        check(`${label} (inline module ${i + 1})`, dirname(file), code),
      );
    }
  }
  return problems;
}
