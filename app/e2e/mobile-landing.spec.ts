import { expect, test } from "@playwright/test";

const base = "http://127.0.0.1:4174";
const pages = [
  { path: "/", pre: ".land-term:has(#install-snippet) pre", copy: ".land-term:has(#install-snippet) .land-term-copy" },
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

  test(`${path} code block wraps its long lines at 360px`, async ({ page }) => {
    await page.setViewportSize(sizes[0]);
    await page.goto(`${base}${path}`);
    await page.evaluate(() => document.fonts.ready);
    const pr = page.locator(preSel);
    const m = await pr.evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
      font: parseFloat(getComputedStyle(el).fontSize),
    }));
    // No part of a line is hidden at the right edge.
    expect(m.scroll).toBeLessThanOrEqual(m.client);
    expect(m.font).toBeGreaterThanOrEqual(13);
    const copy = page.locator(copySel);
    const r = await copy.boundingBox();
    expect(r).not.toBeNull();
    expect(r!.x).toBeGreaterThanOrEqual(0);
    expect(r!.x + r!.width).toBeLessThanOrEqual(360);
  });
}

test("the icp CLI commands of the install section open and wrap at 360px", async ({ page }) => {
  await page.setViewportSize(sizes[0]);
  await page.goto(`${base}/`);
  await page.evaluate(() => document.fonts.ready);
  const pre = page.locator(".land-cli pre");
  await expect(pre).toBeHidden();
  await page.locator(".land-cli summary").click();
  await expect(pre).toBeVisible();
  const m = await pre.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(m.scroll).toBeLessThanOrEqual(m.client);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test("no code block of the docs hides a part of a line at 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/docs/`);
  await page.evaluate(() => document.fonts.ready);
  const cut = await page
    .locator("pre")
    .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).length);
  expect(cut).toBe(0);
});
