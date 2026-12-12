import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

async function signedOut(page: Page, noPublic = false) {
  await page.addInitScript((none) => {
    localStorage.setItem("e2e-signed-out", "1");
    if (none) localStorage.setItem("e2e-no-public-sites", "1");
  }, noPublic);
}

async function onlyHeaderButton(page: Page) {
  const buttons = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(buttons).toHaveCount(1);
  await expect(page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true })).toHaveCount(1);
  await expect(page.locator("main").getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
}

test("signed out with a public site: one Sign in button, in the header", async ({ page }) => {
  await signedOut(page);
  await step(page, "open the sites page", async () => {
    await page.goto("/");
    await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
    await onlyHeaderButton(page);
    const head = page.locator("[data-sites-head]");
    await expect(head.getByRole("button", { name: "Sign in" })).toHaveCount(0);
    await expect(head.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  });
});

test("signed out with no public site: a sentence, no button in the page", async ({ page }) => {
  await signedOut(page, true);
  await page.goto("/");
  await expect(page.locator("main").getByText("Sign in to see your sites.")).toBeVisible();
  await onlyHeaderButton(page);
});

test("signed out on a private site and on settings: one Sign in button", async ({ page }) => {
  await signedOut(page);
  await step(page, "private site", async () => {
    await page.goto("/site/?id=shop");
    await expect(page.locator("[data-notice]")).toBeVisible();
    await onlyHeaderButton(page);
  });
  await step(page, "settings", async () => {
    await page.goto("/settings/");
    await expect(page.locator("[data-notice]")).toBeVisible();
    await onlyHeaderButton(page);
  });
});

test("the header Sign in signs in", async ({ page }) => {
  await signedOut(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const account = page.locator("header.dash-top").getByRole("button", { name: /^Account:/ });
  await expect(account).toBeVisible();
  await expect(page.locator("[data-sites-head] [data-add-site]")).toBeVisible();
  await account.click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true })).toHaveCount(1);
});

test("signed out on a public site: the switcher lists the public sites", async ({ page }) => {
  await signedOut(page);
  await page.goto("/site/?id=landing");
  await page.getByRole("button", { name: /^Site: landing/ }).click();
  const menu = page.getByRole("menu", { name: "Sites" });
  await expect(menu.getByRole("menuitem", { name: /landing/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Add site" })).toHaveCount(0);
});
