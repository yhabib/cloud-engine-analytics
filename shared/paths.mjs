import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const sharedDir = dirname(fileURLToPath(import.meta.url));
export const stylesDir = join(sharedDir, "styles");
export const fontsDir = join(sharedDir, "fonts");
export const uiDir = join(sharedDir, "ui");
