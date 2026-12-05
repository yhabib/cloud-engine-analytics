import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  cssRules,
  hasRawColor,
  readStyle as readSharedStyle,
  usedVars,
} from "@cloud-engine-analytics/shared/css-helpers.mjs";

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), "styles");

export function readStyle(name: string): string {
  const own = join(stylesDir, `${name}.css`);
  return existsSync(own) ? readFileSync(own, "utf8") : readSharedStyle(name);
}

export function tokenNames(): Set<string> {
  return new Set(readStyle("tokens").match(/--[\w-]+(?=\s*:)/g) ?? []);
}

export { cssRules, hasRawColor, usedVars };
