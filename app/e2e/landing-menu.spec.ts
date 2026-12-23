import { expect, test, type Page } from "@playwright/test";

const base = "http://127.0.0.1:4174";
const names = ["Privacy", "Features", "Compare", "Install", "Docs", "GitHub"];

const button = (page: Page) => page.getByRole("button", { name: "Menu", exact: true });
const menu = (page: Page) => page.getByRole("navigation", { name: "Main" });

test.use({ viewport: { width: 390, height: 844 } });

for (const path of ["/", "/docs/"]) {
  test(`${path} opens and closes the menu of the phone header`, async ({ page }) => {
    await page.goto(`${base}${path}`);
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");

    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-expanded", "true");
    await expect(menu(page).getByRole("link")).toHaveText(names);
    for (const link of await menu(page).getByRole("link").all()) {
      const box = await link.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(40);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    await button(page).click();
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");

    // The keyboard: Tab goes from the button into the menu, and Escape gives the focus back.
    for (const key of ["Enter", "Space"]) {
      await button(page).press(key);
      await expect(menu(page)).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(menu(page).getByRole("link", { name: "Privacy" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu(page)).toBeHidden();
      await expect(button(page)).toBeFocused();
      await expect(button(page)).toHaveAttribute("aria-expanded", "false");
    }
    await button(page).press("Enter");
    await button(page).press("Enter");
    await expect(menu(page)).toBeHidden();

    await button(page).click();
    await page.mouse.click(20, 700);
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  });

  for (const width of [360, 390, 480, 481, 768, 900]) {
    test(`${path} keeps the header in one row with no sideways scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base}${path}`);
      await page.evaluate(() => document.fonts.ready);
      const row = [
        page.getByRole("link", { name: "Cloud Engine Analytics", exact: true }),
        page.locator("[data-theme-toggle]"),
        button(page),
        page.locator(".dash-top").getByRole("link", { name: "Live dashboard" }),
      ];
      let right = 0;
      for (const item of row) {
        const box = await item.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(right);
        expect(Math.abs(box!.y + box!.height / 2 - 34)).toBeLessThanOrEqual(2);
        right = box!.x + box!.width;
      }
      expect(right).toBeLessThanOrEqual(width - 20 + 0.5);
      await button(page).click();
      await expect(menu(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

test("a click on a link of the menu goes to the section and closes the menu", async ({ page }) => {
  await page.goto(`${base}/`);
  await button(page).click();
  await menu(page).getByRole("link", { name: "Compare" }).click();
  await expect(menu(page)).toBeHidden();
  await expect(page).toHaveURL(`${base}/#compare`);
  await expect(page.locator("#compare")).toBeInViewport();
});

test("a wide window shows the links in the header and no menu button", async ({ page }) => {
  await page.goto(`${base}/`);
  await button(page).click();
  await page.setViewportSize({ width: 901, height: 800 });
  await expect(button(page)).toBeHidden();
  await expect(menu(page).getByRole("link")).toHaveText(names);
  const right = await menu(page).evaluate((el) => el.getBoundingClientRect().right);
  const next = await page.locator("[data-theme-toggle]").evaluate((el) => el.getBoundingClientRect().left);
  expect(right).toBeLessThanOrEqual(next);
  await expect(page.locator("#land-nav:popover-open")).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the menu still opens", async ({ page }) => {
    await page.goto(`${base}/`);
    await button(page).click();
    await expect(menu(page).getByRole("link")).toHaveText(names);
  });
});
