import { expect, test, type Page } from "@playwright/test";

const base = "http://127.0.0.1:4174";

async function hiddenElements(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => {
        const s = getComputedStyle(el);
        return s.display !== "none" && s.opacity === "0";
      })
      .map((el) => el.tagName.toLowerCase() + "." + el.className),
  );
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the landing page is complete and static", async ({ page }) => {
    await page.goto(`${base}/`);
    expect(await hiddenElements(page)).toEqual([]);
    await expect(page.locator("h1.land-h1")).toBeVisible();
  });
});

test("with reduced motion the landing page is complete and static", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${base}/`);
  expect(await hiddenElements(page)).toEqual([]);
});

test("under automation (navigator.webdriver) the landing page is static", async ({ page }) => {
  await page.goto(`${base}/`);
  await page.evaluate(() => document.fonts.ready);
  expect(await hiddenElements(page)).toEqual([]);
  await expect(page.locator(".land-slip")).not.toHaveClass(/land-print/);
});
