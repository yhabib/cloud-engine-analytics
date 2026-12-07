import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stylesDir as sharedStylesDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { describe, expect, test } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const appStylesDir = resolve(here, "../styles");

const FORBIDDEN = /#2b57c9|#1f44a6|#7ba2ff|#9bb9ff|--color-accent\b|--color-focus\b/i;

function cssFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".css"))
    .sort()
    .map((f) => join(dir, f));
}

describe("design tokens and primary button styles", () => {
  test("no stylesheet in shared/styles or app/styles contains removed blue colours or tokens", () => {
    const files = [...cssFiles(sharedStylesDir), ...cssFiles(appStylesDir)];
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const css = readFileSync(file, "utf8");
      expect(css, `${file} contains a forbidden colour or token`).not.toMatch(FORBIDDEN);
    }
  });

  test(".button--primary in shared/styles/button.css uses the pill design tokens", () => {
    const css = readFileSync(join(sharedStylesDir, "button.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selectors: m[1].split(",").map((s) => s.trim().replace(/\s+/g, " ")),
      body: m[2],
    }));

    const primaryDecls = rules
      .filter((r) => r.selectors.includes(".button--primary"))
      .map((r) => r.body)
      .join("\n");

    expect(primaryDecls).toContain("var(--dash-pill)");
    expect(primaryDecls).toContain("var(--dash-pill-ink)");
    expect(primaryDecls).toContain("var(--radius-full)");
  });

  test("app/src/styles.css does not import tabs.css and no stylesheet has a selector of a deleted class", () => {
    const entry = readFileSync(join(here, "styles.css"), "utf8");
    expect(entry).not.toMatch(/tabs\.css/);

    const deleted =
      /\.(?:dashboard__tile|dashboard__legend|chart__|tabs__|card__footer\b|copy__button\b|hero\b|hero__|features\b|features__|keys-panel\b|keys-title\b|keys-btn--help\b|custom-picker__actions\b)/;
    for (const file of [...cssFiles(sharedStylesDir), ...cssFiles(appStylesDir)]) {
      const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]).filter((s) => !s.trim().startsWith("@"));
      for (const selector of selectors) {
        expect(selector, `${file} still has a selector of a deleted class`).not.toMatch(deleted);
      }
    }
  });
});
