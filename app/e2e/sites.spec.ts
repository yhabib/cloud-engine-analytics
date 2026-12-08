import type { Locator, Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const CANISTER = "ryjl3-tyaaa-aaaaa-aaaba-cai";

async function inViewport(page: Page, box: Locator) {
  const rect = await box.boundingBox();
  const view = page.viewportSize();
  expect(rect, "the menu has a box").not.toBeNull();
  if (!rect || !view) return;
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(view.width);
  expect(rect.y + rect.height).toBeLessThanOrEqual(view.height);
}

test("sites grid shows fixture sites, totals, canister status and search", async ({ page }) => {
  await step(page, "open the sites grid", async () => {
    await page.goto("/");
    const landing = page.locator('[data-site-card="landing"]');
    const shop = page.locator('[data-site-card="shop"]');
    await expect(landing).toBeVisible();
    await expect(shop).toBeVisible();
    await expect(landing).toContainText("142");
    await expect(landing).toContainText("visitors in last 24h");
    await expect(shop).toContainText("48");
    await expect(page.locator("[data-all-sites]")).toContainText("All sites");
    await expect(page.locator("[data-all-sites]")).toContainText("190");
    const status = page.locator("[data-canister-status]");
    await expect(status).toContainText("5.00 T cycles");
    await expect(status).toContainText("4.0 MiB");
    await expect(status).toContainText("1.0 MiB");
  });

  await step(page, "focus search with / and filter sites", async () => {
    await page.keyboard.press("/");
    const search = page.getByLabel("Search sites");
    await expect(search).toBeFocused();
    await search.fill("shop");
    await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
    await expect(page.locator('[data-site-card="landing"]')).toHaveCount(0);

    await search.fill("no-such-site");
    await expect(page.locator("[data-site-none]")).toHaveText("No site matches your search.");

    await search.fill("");
    await expect(page.locator("[data-site-card]")).toHaveCount(2);
  });
});

test("the canister box shows Included in your engine for 0 cycles", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-zero-cycles", "1"));
  await page.goto("/");
  const status = page.locator("[data-canister-status]");
  await expect(status).toContainText("Cycles");
  await expect(status).toContainText("Included in your engine");
  await expect(status).not.toContainText("T cycles");
  await expect(status).toContainText("4.0 MiB");
  await expect(status).toContainText("1.0 MiB");
});

test("sort menu stays in the viewport at 360 px and switches sort order", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const sortButton = page.getByRole("button", { name: "Most visitors" });
  await expect(sortButton).toBeVisible();
  await expect(sortButton).toHaveAttribute("aria-haspopup", "menu");

  await step(page, "open the sort menu and choose Name", async () => {
    await sortButton.click();
    const menu = page.getByRole("menu", { name: "Sort sites" });
    await expect(menu).toBeVisible();
    await inViewport(page, menu);
    await menu.getByRole("menuitemradio", { name: "Name" }).click();
    await expect(menu).toBeHidden();
    const updated = page.getByRole("button", { name: "Name" });
    await expect(updated).toBeVisible();
    await expect(updated).toBeFocused();
    const ids = await page.locator("[data-site-card]").evaluateAll((els) => els.map((e) => e.dataset.siteCard));
    expect(ids).toEqual(["landing", "shop"]);
  });

  await step(page, "switch back to Most visitors", async () => {
    await page.getByRole("button", { name: "Name" }).click();
    const menu = page.getByRole("menu", { name: "Sort sites" });
    await expect(menu.getByRole("menuitemradio", { name: "Name" })).toHaveAttribute("aria-checked", "true");
    await menu.getByRole("menuitemradio", { name: "Most visitors" }).click();
    await expect(page.getByRole("button", { name: "Most visitors" })).toBeVisible();
    const ids = await page.locator("[data-site-card]").evaluateAll((els) => els.map((e) => e.dataset.siteCard));
    expect(ids).toEqual(["landing", "shop"]);
  });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a site card carries the canister query parameter", async ({ page }) => {
  await page.goto(`/?canister=${CANISTER}`);
  await expect(page.getByRole("link", { name: "Add site" })).toHaveAttribute(
    "href",
    `/settings/?canister=${CANISTER}#add-site`,
  );
  await page.getByRole("link", { name: "landing" }).click();
  await expect(page).toHaveURL(new RegExp(`/site/\\?id=landing&canister=${CANISTER}$`));
});

test("/sites/?id=landing redirects to /site/?id=landing", async ({ page }) => {
  await page.goto("/sites/?id=landing");
  await expect(page).toHaveURL(/\/site\/\?id=landing$/);
  await expect(page.getByRole("button", { name: /last 30 days/i })).toBeVisible();
});
