import { expect, test, type Page } from "@playwright/test";

// The stub build: the live panel has data.
const base = "http://127.0.0.1:4175";

const desktop = [
  { width: 1280, height: 632, panel: 60 },
  { width: 1366, height: 650, panel: 60 },
  { width: 1440, height: 780, panel: 150 },
  { width: 1536, height: 730, panel: 60 },
  { width: 1920, height: 950, panel: 150 },
];
const phone = [
  { width: 360, height: 640, panelTop: 563 },
  { width: 390, height: 664, panelTop: 538 },
  { width: 390, height: 844, panelTop: 538 },
];

async function open(page: Page, font: "web font" | "fallback font") {
  if (font === "fallback font") await page.route("**/fonts/*.woff2", (route) => route.abort());
  await page.goto(`${base}/`);
  await expect(page.locator("#preview .land-panel-line").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => [...document.fonts].some((f) => f.status === "loaded" && f.family === "Switzer")),
  ).toBe(font === "web font");
}

function measure(page: Page) {
  return page.evaluate(() => {
    const find = (selector: string) => document.querySelector(selector) as HTMLElement;
    const lines = (el: HTMLElement) => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
    return {
      lines: lines(find(".land-h1")),
      bandLines: lines(find(".land-band-title")),
      fontSize: parseFloat(getComputedStyle(find(".land-h1")).fontSize),
      bandFontSize: parseFloat(getComputedStyle(find(".land-band-title")).fontSize),
      ctaBottom: find(".land-hero .land-cta").getBoundingClientRect().bottom,
      panelTop: find(".land-panel").getBoundingClientRect().top,
    };
  });
}

for (const font of ["web font", "fallback font"] as const) {
  for (const { width, height, panel } of desktop) {
    test(`the first screen shows the actions and the live panel at ${width}x${height}, ${font}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, font);
      const m = await measure(page);
      expect(m.lines).toBe(2);
      expect(m.bandFontSize).toBe(m.fontSize);
      expect(m.ctaBottom).toBeLessThanOrEqual(height);
      expect(height - m.panelTop).toBeGreaterThanOrEqual(panel);
    });
  }

  for (const { width, height, panelTop } of phone) {
    test(`the hero of a phone keeps its size at ${width}x${height}, ${font}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, font);
      const m = await measure(page);
      expect(m.fontSize).toBe(52);
      expect(m.panelTop).toBeLessThanOrEqual(panelTop + 0.5);
    });
  }

  test(`the headline has 2 lines at each width from 768px up, ${font}`, async ({ page }) => {
    await open(page, font);
    for (let width = 768; width <= 2560; width += 32) {
      await page.setViewportSize({ width, height: 900 });
      expect((await measure(page)).lines, `${width}px`).toBe(2);
    }
  });
}

test("the hero has the install button and then the link to the live dashboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/`);
  await expect(page.locator(".land-hero .land-cta a")).toHaveText(["Install it", "Live dashboard"]);
});
