import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

test("palette: a period, a filter, the button and Escape on the site page", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.locator("#say")).toContainText(" had ");
  const dialog = page.getByRole("dialog", { name: "Jump to" });

  await page.keyboard.press("ControlOrMeta+K");
  await expect(dialog).toBeVisible();
  await page.keyboard.type("7 days");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/range=7d/);

  await expect(page.locator("#say")).toContainText(" had ");
  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("/docs");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/f\.path=/);

  await page.getByRole("button", { name: "Jump to" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("palette: opens from the search box on the sites page and goes to a site", async ({ page }) => {
  await page.goto("/");
  const search = page.locator("#site-search");
  await expect(search).toBeVisible();
  await search.focus();
  await page.keyboard.press("ControlOrMeta+K");
  const dialog = page.getByRole("dialog", { name: "Jump to" });
  await expect(dialog).toBeVisible();
  await page.keyboard.type("landing");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/site\/\?id=landing/);
});
