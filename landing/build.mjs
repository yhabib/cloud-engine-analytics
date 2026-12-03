import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const trackerFile = resolve(here, "../tracker/dist/tracker.js");
export const defaultOutDir = join(here, "dist");

export function build(outDir = defaultOutDir) {
  if (!existsSync(trackerFile)) {
    throw new Error(
      "tracker/dist/tracker.js not found: run `npm ci && npm run build` in tracker/ first.",
    );
  }
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(join(here, "index.html"), join(outDir, "index.html"));
  cpSync(trackerFile, join(outDir, "tracker.js"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    build();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
