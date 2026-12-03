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
