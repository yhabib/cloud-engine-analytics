import { readFileSync } from "node:fs";
import { expect, expect404, test } from "./helpers.ts";

const { version } = JSON.parse(readFileSync(new URL("../../tracker/package.json", import.meta.url), "utf8"));

for (const path of ["/", "/site/?id=landing", "/settings/"]) {
  test(`${path} shows the app and backend versions in the footer`, async ({ page }) => {
    await page.goto(path);
    const versions = page.locator("footer [data-versions]");
    await expect(versions).toBeVisible();
    await expect(versions).toHaveText(`App ${version} · Backend 0.1.0`);
  });
}

// A short page: the footer ends at the bottom of the window. A long page: the footer comes after the content.
const SHORT: { name: string; path: string; seed: Record<string, string>; missing?: boolean }[] = [
  { name: "the sites page", path: "/", seed: { "e2e-signed-out": "1" } },
  { name: "a private site, signed out", path: "/site/?id=shop", seed: { "e2e-signed-out": "1" } },
  { name: "an unknown site", path: "/site/?id=nope", seed: {} },
  { name: "an unknown page", path: "/no/such/page", seed: {}, missing: true },
  { name: "Settings, signed out", path: "/settings/", seed: { "e2e-signed-out": "1" } },
];

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  for (const { name, path, seed, missing } of SHORT) {
    test(`${viewport.width} px, ${name}: the footer sits at the bottom of the window`, async ({ page, baseURL }) => {
      if (missing) expect404(page, new URL(path, baseURL).href);
      await page.setViewportSize(viewport);
      await page.addInitScript((seed) => {
        for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
      }, seed);
      await page.goto(path);
      await expect(page.locator("footer [data-versions]")).toBeVisible();
      const box = await page.locator("footer").boundingBox();
      expect(Math.round(box!.y + box!.height)).toBe(viewport.height);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
    });
  }

  test(`${viewport.width} px, a report: the footer comes after the content`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/site/?id=landing");
    await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
    const footer = await page.locator("footer").boundingBox();
    const main = await page.locator("main").boundingBox();
    expect(footer!.y).toBeGreaterThan(viewport.height);
    // The margin of the footer, and no more.
    expect(Math.round(footer!.y - (main!.y + main!.height))).toBe(64);
  });
}
