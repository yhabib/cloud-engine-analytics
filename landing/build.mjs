import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

  const stylesDir = join(here, "styles");
  const rest = readdirSync(stylesDir)
    .filter((f) => f.endsWith(".css") && f !== "tokens.css" && f !== "base.css")
    .sort();
  const css = ["tokens.css", "base.css", ...rest].map((f) => readFileSync(join(stylesDir, f), "utf8"));
  writeFileSync(join(outDir, "styles.css"), css.join("\n"));

  const uiDir = join(here, "ui");
  if (existsSync(uiDir)) {
    mkdirSync(join(outDir, "ui"), { recursive: true });
    for (const f of readdirSync(uiDir).filter((f) => f.endsWith(".js"))) {
      cpSync(join(uiDir, f), join(outDir, "ui", f));
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    build();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
