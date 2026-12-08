import { expect, test, type Page } from "@playwright/test";

const base = "http://127.0.0.1:4174";

async function expectStatic(page: Page) {
  await page.goto(`${base}/`);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.scrollTo(0, 0));
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => {
        const s = getComputedStyle(el);
        return s.display !== "none" && s.opacity === "0";
      })
      .map((el) => el.tagName.toLowerCase() + "." + el.className),
  );
  expect(hidden).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.classList.contains("js-motion"))).toBe(false);
  await expect(page.locator("h1.land-h1")).toBeVisible();
  await expect(page.locator(".land-band h2")).toBeVisible();
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the landing page is complete and static", async ({ page }) => {
    await page.goto(`${base}/`);
    const count = await page.locator(".land-rv").count();
    expect(count).toBeGreaterThan(0);
    for (const el of await page.locator(".land-rv, .land-hero .land-w, .land-hero .land-dot").all()) {
      await expect(el).toHaveCSS("opacity", "1");
    }
    await expect(page.locator("html")).not.toHaveClass(/js-motion/);
    await expect(page.locator("h1.land-h1")).toBeVisible();
    await expect(page.locator(".land-band h2")).toBeVisible();
  });
});

test("with reduced motion the landing page is complete and static", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectStatic(page);
});

test("under automation (navigator.webdriver) the landing page is static", async ({ page }) => {
  await expectStatic(page);
});
