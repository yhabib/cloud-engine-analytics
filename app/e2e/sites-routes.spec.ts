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
  await expect(page.getByRole("button", { name: "30 days", exact: true })).toBeVisible();
});

test("legacy site links keep the range and metric", async ({ page }) => {
  await page.goto("/sites/landing?range=7d&metric=views");
  await expect(page).toHaveURL("/site/?id=landing&range=7d&metric=views");
  await expect(page.getByRole("button", { name: "7 days", exact: true })).toBeVisible();
});

test("legacy site links accept a trailing slash", async ({ page }) => {
  await page.goto("/sites/landing/");
  await expect(page).toHaveURL("/site/?id=landing");
});

test("the switcher on the sites page says All sites and lists the sites", async ({ page }) => {
  await page.goto("/?canister=aaaaa-aa");
  const button = page.getByRole("button", { name: "Site: all sites. Change the site." });
  await expect(button).toContainText("All sites");
  await button.click();
  const menu = page.getByRole("menu", { name: "Sites" });
  const landing = menu.getByRole("menuitem", { name: /landing/ });
  await expect(landing).toContainText("landing.example");
  await expect(landing).toContainText(/\d/);
  await expect(landing).toHaveAttribute("href", /^\/site\/\?id=landing/);
  await expect(menu.getByRole("menuitem", { name: "All sites" })).toHaveAttribute("href", /^\/(\?|$)/);
});

test("the switcher links keep ?canister=", async ({ page }) => {
  await page.goto("/?canister=aaaaa-aa");
  await page.getByRole("button", { name: /^Site:/ }).click();
  const menu = page.getByRole("menu", { name: "Sites" });
  await expect(menu.getByRole("menuitem", { name: /landing/ })).toHaveAttribute("href", /canister=aaaaa-aa/);
  await expect(menu.getByRole("menuitem", { name: "All sites" })).toHaveAttribute("href", /canister=aaaaa-aa/);
});
