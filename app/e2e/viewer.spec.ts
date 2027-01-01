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
    await expect(page.locator(".owner-setup")).toHaveCount(0);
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
  await expect(page.locator(".owner-setup")).toHaveCount(0);
});

test("a viewer of no site and no public site is told to ask for an invite link", async ({ page }) => {
  await viewerOf(page, "", true);
  await page.goto("/");
  const block = page.locator('[data-owner-setup="invite"]');
  await expect(block).toContainText("This Internet Identity has no access.");
  await expect(block).toContainText("Ask an owner of this dashboard for an invite link.");
  // The canister has an owner: no setup code step, no CLI command and no principal to copy.
  await expect(page.locator("#setup-code")).toHaveCount(0);
  await expect(block.locator("[data-command]")).toHaveCount(0);
  await expect(block.locator("[data-principal]")).toHaveCount(0);
});

test("a viewer sees no Add site in the switcher", async ({ page }) => {
  await viewerOf(page, "shop");
  await page.goto("/");
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await page.getByRole("button", { name: /^Site:/ }).click();
  const menu = page.getByRole("dialog", { name: "Sites" });
  await expect(menu.getByRole("link", { name: /shop/ })).toBeVisible();
  await expect(menu.getByRole("link", { name: "All sites" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Add site" })).toHaveCount(0);
  await expect(page.locator("[data-add-site]")).toHaveCount(0);
});

test("a viewer gets a note that says why the list can be short", async ({ page }) => {
  await viewerOf(page, "");
  await page.goto("/?canister=aaaaa-aa");
  await expect(page.locator("[data-site-card]")).toHaveCount(1);
  const note = page.locator("[data-viewer-note]");
  await expect(note).toContainText("You are signed in as a viewer. Owners see all sites.");
  await expect(note).toContainText("To see another site, ask an owner for an invite link.");
  // The note names no hidden site and no count.
  await expect(note).not.toContainText("shop");
  await expect(note).not.toContainText(/\d+ (more |other |hidden )?sites?/);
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

for (const width of [1440, 390]) {
  test(`no access, ${width} px: the text, no sideways scroll, and Check again`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await viewerOf(page, "", true);
    await page.goto("/");
    const block = page.locator('[data-owner-setup="invite"]');
    await expect(block).toContainText("An owner makes the link in Settings, under Access.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Check again says that it checks, and then that the identity still has no access.
    await page.evaluate(() => localStorage.setItem("e2e-slow", "600"));
    await block.getByRole("button", { name: "Check again" }).click();
    await expect(block.getByRole("button", { name: "Checking…" })).toBeVisible();
    await expect(block.getByRole("button", { name: "Check again" })).toBeVisible();
    await expect(block.locator("[data-owner-status]")).toHaveText(/still has no access/);
  });
}

test("no access: Settings shows the same block", async ({ page }) => {
  await viewerOf(page, "", true);
  await page.goto("/settings/");
  const block = page.locator('[data-owner-setup="invite"]');
  await expect(block).toContainText("Ask an owner of this dashboard for an invite link.");
  await block.getByRole("button", { name: "Check again" }).click();
  await expect(block.locator("[data-owner-status]")).toHaveText(/still has no access/);
});

test("a private site, signed out: one line says to sign in, and the page has no controls of a report", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.goto("/site/?id=shop");
  await expect(page.locator("#report p")).toHaveText("This site is private. Sign in to see it.");
  await expect(page.locator(".bar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Filter|Share)$/ })).toHaveCount(0);
  await expect(page.locator("[data-owner-setup]")).toHaveCount(0);
  // The header and the card have the way in.
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(2);
});

test("an unknown site has no controls of a report", async ({ page }) => {
  await page.goto("/site/?id=nope");
  await expect(page.locator("#report")).toContainText("There is no site with this ID.");
  await expect(page.locator(".bar")).toHaveCount(0);
});

test("no access, site page: the block and the focus stay during Check again", async ({ page }) => {
  await viewerOf(page, "", true);
  await page.goto("/site/?id=shop");
  const block = page.locator('[data-owner-setup="invite"]');
  await expect(block).toContainText("Ask an owner of this dashboard for an invite link.");
  await page.evaluate(() => localStorage.setItem("e2e-slow", "600"));
  await block.getByRole("button", { name: "Check again" }).click();
  const checking = page.locator(".owner-setup").getByRole("button", { name: "Checking…" });
  await expect(checking).toBeFocused();
  await expect(page.locator(".dash-frame")).toHaveCount(0);
  await expect(page.locator(".bar")).toHaveCount(0);
  await expect(block.locator("[data-owner-status]")).toHaveText(/still has no access/);
  await expect(block.getByRole("button", { name: "Check again" })).toBeFocused();
});

test("no access: after an owner gives access, Check again opens the sites, and the block does not come back", async ({
  page,
}) => {
  await viewerOf(page, "", true);
  await page.goto("/");
  const block = page.locator(".owner-setup");
  await expect(block).toBeVisible();
  // An owner added this identity.
  await page.evaluate(() => {
    localStorage.removeItem("e2e-viewer");
    localStorage.setItem("e2e-slow", "400");
  });
  await block.getByRole("button", { name: "Check again" }).click();
  await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
  await expect(block).toHaveCount(0);
  // A later load shows the waiting rows of the list, not the owner block.
  await page
    .locator("header.dash-top")
    .getByRole("button", { name: /^Account:/ })
    .click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator(".s-list[aria-busy]")).toBeVisible();
  await expect(block).toHaveCount(0);
});

test("a viewer has no Settings link, and Settings says that it is for owners", async ({ page }) => {
  await viewerOf(page, "shop");
  await page.goto("/");
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  const settings = page.getByRole("navigation").getByRole("link", { name: "Settings" });
  await expect(settings).toHaveCount(0);
  await page.goto("/site/?id=shop");
  await expect(page.locator(".ledger-row").first()).toBeVisible();
  await expect(settings).toHaveCount(0);
  await page.goto("/settings/");
  const block = page.locator('[data-owner-setup="invite"]');
  await expect(block).toContainText("Settings is for owners.");
  await expect(block).not.toContainText("has no access");
  await block.getByRole("link", { name: "Show the sites that you can read" }).click();
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
});

test("a private site of another viewer says that this identity cannot read it", async ({ page }) => {
  await viewerOf(page, "landing");
  await page.goto("/site/?id=shop");
  const block = page.locator('[data-owner-setup="invite"]');
  await expect(block).toContainText("This Internet Identity cannot read this site.");
  await expect(block.getByRole("link", { name: "Show the sites that you can read" })).toHaveAttribute("href", "/");
});
