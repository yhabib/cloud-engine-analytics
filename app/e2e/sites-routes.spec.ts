import { expect, test } from "./helpers.ts";

test("/sites opens the sites list", async ({ page }) => {
  const response = await page.goto("/sites");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL("/");
  const landing = page.locator('[data-site-card="landing"]');
  await expect(landing).toBeVisible();
  await expect(landing).toHaveAttribute("href", "/site/?id=landing");
});

test("/sites/landing opens the landing site", async ({ page }) => {
  const response = await page.goto("/sites/landing");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL("/site/?id=landing");
  await expect(page.getByRole("button", { name: /last 30 days/i })).toBeVisible();
});

test("legacy site links keep the range and metric", async ({ page }) => {
  await page.goto("/sites/landing?range=7d&metric=views");
  await expect(page).toHaveURL("/site/?id=landing&range=7d&metric=views");
  await expect(page.getByRole("button", { name: /last 7 days/i })).toBeVisible();
});

test("legacy site links accept a trailing slash", async ({ page }) => {
  await page.goto("/sites/landing/");
  await expect(page).toHaveURL("/site/?id=landing");
});
