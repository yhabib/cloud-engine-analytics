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

for (const width of [1440, 390]) {
  test(`not an owner yet, ${width} px: the steps, the whole command, Copy and Check again`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width, height: 900 });
    await viewerOf(page, "", true);
    await page.goto("/");
    const block = page.locator(".owner-setup");
    await expect(block.locator(".owner-steps > li")).toHaveCount(4);
    await expect(block).toContainText("icp identity link web <name> --app <engine-console-host>");
    await expect(block).toContainText("The identity that installed the app is normally a controller");
    await expect(block).toContainText("icp identity reauth <name>");

    // The command wraps: nothing of it is cut off, and the page has no sideways scroll.
    const command = block.locator("[data-command]");
    const principal = await block.locator("[data-principal]").innerText();
    await expect(command).toHaveText(
      new RegExp(`^icp canister call -n ic \\S+ add_owner '\\(principal "${principal}"\\)'$`),
    );
    const pre = block.locator(".command:has([data-command])").locator("pre");
    expect(await pre.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Copy works from the keyboard and gives the one line.
    const copy = block.locator(".command:has([data-command])").getByRole("button", { name: "Copy" });
    await copy.focus();
    await page.keyboard.press("Enter");
    await expect(block.locator(".command:has([data-command])").getByRole("button")).toHaveText("Copied");
    await expect(block.locator(".command:has([data-command])").getByRole("status")).toHaveText("Copied");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(await command.innerText());
    expect(copied).not.toContain("\n");

    // Check again says that it checks, and then that the identity is still not an owner.
    await page.evaluate(() => localStorage.setItem("e2e-slow", "600"));
    await block.getByRole("button", { name: "Check again" }).click();
    await expect(block.getByRole("button", { name: "Checking…" })).toBeVisible();
    await expect(block.getByRole("button", { name: "Check again" })).toBeVisible();
    await expect(block.locator("[data-owner-status]")).toHaveText(/still not an owner/);
  });
}

test("not an owner yet: Settings shows the same block", async ({ page }) => {
  await viewerOf(page, "", true);
  await page.goto("/settings/");
  const block = page.locator(".owner-setup");
  await expect(block.locator(".owner-steps > li")).toHaveCount(4);
  await expect(block.locator("[data-command]")).toHaveText(/add_owner/);
  await block.getByRole("button", { name: "Check again" }).click();
  await expect(block.locator("[data-owner-status]")).toHaveText(/still not an owner/);
});

test("not an owner yet, site page: the block and the focus stay during Check again", async ({ page }) => {
  await viewerOf(page, "", true);
  await page.goto("/site/?id=shop");
  const block = page.locator(".owner-setup");
  await expect(block.locator("[data-command]")).toHaveText(/add_owner/);
  await page.evaluate(() => localStorage.setItem("e2e-slow", "600"));
  await block.getByRole("button", { name: "Check again" }).click();
  const checking = block.getByRole("button", { name: "Checking…" });
  await expect(checking).toBeFocused();
  await expect(page.locator(".dash-frame")).toHaveCount(0);
  await expect(block.locator("[data-owner-status]")).toHaveText(/still not an owner/);
  await expect(block.getByRole("button", { name: "Check again" })).toBeFocused();
});

test("not an owner yet: after the command, Check again opens the sites, and the block does not come back", async ({
  page,
}) => {
  await viewerOf(page, "", true);
  await page.goto("/");
  const block = page.locator(".owner-setup");
  await expect(block).toBeVisible();
  // The command ran: the identity is an owner now.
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
