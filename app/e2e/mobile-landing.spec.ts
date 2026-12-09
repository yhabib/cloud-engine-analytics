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

test("the hero command truncates and keeps Copy fully visible at 360px", async ({ page }) => {
  await page.setViewportSize(sizes[0]);
  await page.goto(`${base}/`);
  await page.evaluate(() => document.fonts.ready);
  const chip = page.locator(".land-hero .land-cmd");
  await expect(chip).toBeInViewport({ ratio: 1 });
  const line = await chip
    .locator(".land-cmd-line")
    .evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(line.scroll).toBeGreaterThan(line.client);
  await expect(chip.getByRole("button", { name: "Copy" })).toBeInViewport({
    ratio: 1,
  });
});

for (const width of [901, 1000, 1024, 1090]) {
  test(`the hero command does not cover the lede at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/`);
    await page.evaluate(() => document.fonts.ready);
    const lede = await page.locator(".land-hero .land-lede").boundingBox();
    const chip = await page.locator(".land-hero .land-cmd").boundingBox();
    expect(lede).not.toBeNull();
    expect(chip).not.toBeNull();
    const overlapX = Math.min(lede!.x + lede!.width, chip!.x + chip!.width) - Math.max(lede!.x, chip!.x);
    const overlapY = Math.min(lede!.y + lede!.height, chip!.y + chip!.height) - Math.max(lede!.y, chip!.y);
    expect(overlapX > 0 && overlapY > 0).toBe(false);
  });
}
