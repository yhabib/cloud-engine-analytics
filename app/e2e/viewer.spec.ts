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

test("a viewer gets one line that says why the list can be short", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await viewerOf(page, "");
  await page.goto("/?canister=aaaaa-aa");
  await expect(page.locator("[data-site-card]")).toHaveCount(1);
  const note = page.locator("[data-viewer-note]");
  await expect(note).toContainText("You are signed in as a viewer. Owners see all sites.");
  const principal = (await note.locator("[data-principal]").textContent()) ?? "";
  expect(principal.length).toBeGreaterThan(5);
  // The note names no hidden site and no count.
  await expect(note).not.toContainText("shop");
  await expect(note).not.toContainText(/\d+ (more |other |hidden )?sites?/);
  await note.getByRole("button", { name: "Copy" }).click();
  await expect(note.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(principal);
  await expect(note.getByRole("link", { name: "See the add_owner command in Settings" })).toHaveAttribute(
    "href",
    "/settings/?canister=aaaaa-aa",
  );
});

test("an owner and a signed-out visitor get no viewer line", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-site-card]")).toHaveCount(2);
  await expect(page.locator("[data-viewer-note]")).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.reload();
  await expect(page.locator("[data-site-card]")).toHaveCount(1);
  await expect(page.locator("[data-viewer-note]")).toHaveCount(0);
});
