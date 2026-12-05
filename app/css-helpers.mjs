import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), "styles");

export function readStyle(name) {
  return readFileSync(join(stylesDir, `${name}.css`), "utf8");
}

export function tokenNames() {
  return new Set(readStyle("tokens").match(/--[\w-]+(?=\s*:)/g) ?? []);
}

export function usedVars(css) {
  return new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]));
}

export function hasRawColor(css) {
  return /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i.test(css);
}

const squash = (s) => s.replace(/\s+/g, " ").trim();

// Index of the first top-level char of `stops` in s from i, skipping strings and parentheses.
function scanTo(s, i, stops) {
  let depth = 0;
  let quote = "";
  for (; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth <= 0 && stops.includes(c)) return i;
  }
  return -1;
}

// Index of the "}" that closes the "{" at open.
function matchBrace(s, open) {
  let depth = 0;
  let quote = "";
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return s.length;
}

function splitTop(s, sep) {
  const parts = [];
  let from = 0;
  for (;;) {
    const at = scanTo(s, from, sep);
    if (at < 0) break;
    parts.push(s.slice(from, at));
    from = at + 1;
  }
  parts.push(s.slice(from));
  return parts;
}

function declarations(body) {
  const decls = {};
  let flat = "";
  for (let i = 0; i < body.length; ) {
    const open = scanTo(body, i, "{");
    if (open < 0) {
      flat += body.slice(i);
      break;
    }
    // a nested rule: keep what precedes its prelude, drop the block
    const semi = body.lastIndexOf(";", open);
    flat += body.slice(i, semi < i ? i : semi + 1);
    i = matchBrace(body, open) + 1;
  }
  for (const part of splitTop(flat, ";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    if (name) decls[name] = squash(part.slice(colon + 1));
  }
  return decls;
}

function collect(css, media, out) {
  let i = 0;
  while (i < css.length) {
    const stop = scanTo(css, i, "{;");
    if (stop < 0) break;
    if (css[stop] === ";") {
      i = stop + 1;
      continue;
    }
    const prelude = squash(css.slice(i, stop));
    const end = matchBrace(css, stop);
    const body = css.slice(stop + 1, end);
    i = end + 1;
    if (prelude.startsWith("@")) {
      const at = /^@([\w-]+)\s*(.*)$/s.exec(prelude);
      const kind = at[1].toLowerCase();
      if (kind === "media") collect(body, squash(at[2]).replace(/\s*:\s*/g, ": "), out);
      else if (["supports", "layer", "container", "document"].includes(kind)) collect(body, media, out);
      continue; // @font-face, @keyframes, @page and others give no entries
    }
    out.push({
      selectors: splitTop(prelude, ",").map(squash).filter(Boolean),
      decls: declarations(body),
      media,
    });
  }
}

export function cssRules(css) {
  const out = [];
  collect(css.replace(/\/\*[\s\S]*?\*\//g, ""), null, out);
  return out;
}
