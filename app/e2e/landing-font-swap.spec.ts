import { expect, test } from "@playwright/test";

const base = "http://127.0.0.1:4174";

// The fonts arrive after the first paint, as on a slow network. The fallback font has the widths of Switzer
// (landing/styles/font-fallback.css), so the swap moves almost nothing.
for (const path of ["/", "/docs/"]) {
  for (const width of [1440, 390]) {
    test(`${path} keeps its layout when the fonts arrive late at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let sendFonts = () => {};
      const wait = new Promise<void>((done) => {
        sendFonts = done;
      });
      await page.route("**/fonts/*.woff2", async (route) => {
        await wait;
        await route.continue();
      });
      await page.addInitScript(() => {
        const w = window as unknown as { shift: number };
        w.shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) w.shift += (entry as unknown as { value: number }).value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
      // The page is on screen before the fonts are.
      await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
      expect(await page.evaluate(() => document.fonts.check("500 16px Switzer"))).toBe(false);
      sendFonts();
      await page.waitForFunction(() => document.fonts.check("500 16px Switzer") && document.fonts.status === "loaded");
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.003);
    });
  }
}
