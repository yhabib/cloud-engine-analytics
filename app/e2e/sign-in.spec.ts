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

test("signed out: a card that says to sign in has a button for it", async ({ page }) => {
  await signedOut(page, true);
  for (const path of ["/", "/settings/", "/site/?id=shop"]) {
    await step(page, path, async () => {
      await page.goto(path);
      await page.locator("[data-notice]").getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.locator("header.dash-top").getByRole("button", { name: /^Account:/ })).toBeVisible();
      await expect(page.locator("[data-notice]")).toHaveCount(0);
    });
  }
});

test("an owner who signs in on the page keeps the Settings link, and the browser keeps no viewer hint", async ({
  page,
}) => {
  await signedOut(page);
  // Each write of the hint, also one that a later write takes back.
  await page.addInitScript(() => {
    const writes: string[] = [];
    (window as unknown as { hintWrites: string[] }).hintWrites = writes;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "viewer") writes.push(value);
      set.call(this, key, value);
    };
  });
  for (const path of ["/", "/site/?id=landing"]) {
    await page.goto(path);
    await page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("navigation").getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(page.locator(path === "/" ? "[data-add-site]" : ".ledger-row").first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { hintWrites: string[] }).hintWrites)).toEqual([]);
  }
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
  const menu = page.getByRole("dialog", { name: "Sites" });
  await expect(menu.getByRole("link", { name: /landing/ })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Add site" })).toHaveCount(0);
});
