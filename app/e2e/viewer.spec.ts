import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

async function viewerOf(page: Page, sites: string, noPublic = false) {
  await page.addInitScript(
    ([list, none]) => {
      localStorage.setItem("e2e-viewer", list as string);
      if (none) localStorage.setItem("e2e-no-public-sites", "1");
    },
    [sites, noPublic],
  );
}

test("a viewer of shop sees the cards and opens the private site", async ({ page }) => {
  await viewerOf(page, "shop");
  await step(page, "open the sites grid", async () => {
    await page.goto("/");
    await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
    await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
    await expect(page.locator("[data-add-site]")).toHaveCount(0);
    await expect(page.getByText("not an owner yet")).toHaveCount(0);
    await expect(page.locator("[data-canister-status]")).toHaveCount(0);
  });
  await step(page, "open the shop site", async () => {
    await page.locator('[data-site-card="shop"]').click();
    await expect(page).toHaveURL(/\/site\/\?id=shop/);
    await expect(page.getByText("not authorized")).toHaveCount(0);
    await expect(page.locator("main")).toContainText(/visitors/i);
  });
});

test("a viewer of no site sees the public site only", async ({ page }) => {
  await viewerOf(page, "");
  await page.goto("/");
  await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
  await expect(page.locator('[data-site-card="shop"]')).toHaveCount(0);
  await expect(page.getByText("not an owner yet")).toHaveCount(0);
});

test("a viewer of no site and no public site sees the principal", async ({ page }) => {
  await viewerOf(page, "", true);
  await page.goto("/");
  await expect(page.getByText("This Internet Identity is not an owner yet.")).toBeVisible();
  await expect(page.locator("[data-principal]")).toBeVisible();
});

test("a viewer sees no Add site in the switcher", async ({ page }) => {
  await viewerOf(page, "shop");
  await page.goto("/");
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await page.getByRole("button", { name: /^Site:/ }).click();
  const menu = page.getByRole("menu", { name: "Sites" });
  await expect(menu.getByRole("menuitem", { name: /shop/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "All sites" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Add site" })).toHaveCount(0);
  await expect(page.locator("[data-add-site]")).toHaveCount(0);
});
