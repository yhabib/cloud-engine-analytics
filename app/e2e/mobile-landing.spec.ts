import { expect, test } from "@playwright/test";

const base = "http://127.0.0.1:4174";
const pages = [
  { path: "/", pre: ".land-term pre", copy: ".land-term-bar .land-term-copy" },
  {
    path: "/docs/",
    pre: "pre.land-pre:has(#docs-install)",
    copy: ".land-code:has(#docs-install) .land-copy",
  },
];
const sizes = [
  { width: 360, height: 800 },
  { width: 412, height: 915 },
];

for (const { path, pre: preSel, copy: copySel } of pages) {
  for (const size of sizes) {
    test(`${path} has no sideways scroll at ${size.width}px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto(`${base}${path}`);
      await page.evaluate(() => document.fonts.ready);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(size.width);
    });
  }

  test(`${path} code block scrolls inside itself at 360px`, async ({ page }) => {
    await page.setViewportSize(sizes[0]);
    await page.goto(`${base}${path}`);
    await page.evaluate(() => document.fonts.ready);
    const pr = page.locator(preSel);
    const m = await pr.evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
      font: parseFloat(getComputedStyle(el).fontSize),
    }));
    expect(m.scroll).toBeGreaterThan(m.client);
    expect(m.font).toBeGreaterThanOrEqual(13);
    const copy = page.locator(copySel);
    const r = await copy.boundingBox();
    expect(r).not.toBeNull();
    expect(r!.x).toBeGreaterThanOrEqual(0);
    expect(r!.x + r!.width).toBeLessThanOrEqual(360);
  });
}
