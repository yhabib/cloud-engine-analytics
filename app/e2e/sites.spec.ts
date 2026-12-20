import { expect, step, test } from "./helpers.ts";

const CANISTER = "ryjl3-tyaaa-aaaaa-aaaba-cai";

test("sites list shows fixture sites, totals, canister status and search", async ({ page }) => {
  await step(page, "open the sites list", async () => {
    await page.goto("/");
    const landing = page.locator('[data-site-card="landing"]');
    const shop = page.locator('[data-site-card="shop"]');
    await expect(landing).toBeVisible();
    await expect(shop).toBeVisible();
    await expect(landing).toHaveAccessibleName("landing, 142 visitors in the last 24 hours");
    await expect(landing).toContainText("landing.example");
    await expect(landing.locator(".s-spark rect")).toHaveCount(24);
    await expect(landing.locator(".s-meta")).toContainText("237");
    await expect(shop).toContainText("48");
    await expect(page.locator("#say")).toHaveText("2 sites had 190 visitors in the last 24 hours.");
    await expect(page.locator("#say b")).toHaveText("190 visitors");
    await expect(page.locator(".say-sub")).toHaveText("Down 2% on the 24 hours before.");
    const status = page.locator("[data-canister-status]");
    await expect(status).toContainText("5.00 T cycles");
    await expect(status).toContainText("4.0 MiB");
    await expect(status).toContainText("1.0 MiB");
  });

  await step(page, "focus search with / and filter sites", async () => {
    await page.keyboard.press("/");
    const search = page.getByLabel("Search sites");
    await expect(search).toBeFocused();
    await search.fill("shop.example");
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

test("segmented sort keeps new sites last and shows silent trackers", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => localStorage.setItem("e2e-ledger-sites", "1"));
  await page.goto("/");
  const sort = page.getByRole("group", { name: "Sort sites" });
  const rows = page.locator("[data-site-card] .s-name b");
  await expect(sort.getByRole("button", { name: "Most visitors", pressed: true })).toBeVisible();
  await expect(rows).toHaveText(["landing", "shop", "retired", "beta"]);

  await sort.getByRole("button", { name: "Biggest change" }).click();
  await expect(sort.getByRole("button", { name: "Biggest change", pressed: true })).toBeFocused();
  await expect(rows).toHaveText(["retired", "landing", "shop", "beta"]);
  const silent = page.locator('[data-site-card="retired"]');
  await expect(silent.locator("[data-silent-flag]")).toHaveText("Tracker silent");
  await expect(silent.locator("[data-change]")).toHaveText("–");

  await sort.getByRole("button", { name: "Name" }).click();
  await expect(sort.getByRole("button", { name: "Name", pressed: true })).toBeFocused();
  await expect(rows).toHaveText(["landing", "retired", "shop", "beta"]);
  const newSite = page.locator(".s-list li").last();
  await expect(newSite.getByText("Waiting for the first page view.")).toBeVisible();
  await newSite.getByRole("button", { name: "Copy" }).click();
  await expect(newSite.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('data-site-id="beta"');

  await sort.getByRole("button", { name: "Most visitors" }).click();
  await expect(rows).toHaveText(["landing", "shop", "retired", "beta"]);
});

test("hovering a bar shows the same UTC hour across all rows", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-08-10T13:30:00Z"));
  await page.goto("/");
  const rows = page.locator("[data-site-card]");
  const landingBars = rows.first().locator(".s-spark");
  const box = await landingBars.boundingBox();
  if (!box) throw new Error("Expected the landing site bars to have a bounding box");
  await landingBars.hover({ position: { x: box.width / 48, y: 15 } });
  await expect(page.locator(".s-head .hour")).toHaveText("14:00 to 15:00");
  await expect(rows.locator(".s-cell.big")).toHaveText(["7", "2"]);
  await expect(rows.locator(".s-meta")).toHaveText(["", ""]);
  await expect(rows.locator(".s-spark rect:first-of-type.on")).toHaveCount(2);

  await landingBars.hover({ position: { x: (box.width * 47) / 48, y: 15 } });
  await expect(page.locator(".s-head .hour")).toHaveText("13:00, this hour so far");
  await expect(rows.locator(".s-cell.big")).toHaveText(["3", "2"]);

  await page.locator("#say").hover();
  await expect(page.locator(".s-head")).toContainText("Visitors per hour, last 24 hours");
  await expect(rows.locator(".s-cell.big")).toHaveText(["142", "48"]);
  await landingBars.dispatchEvent("pointermove", { pointerType: "touch", clientX: box.x + 10 });
  await expect(page.locator(".s-head .hour")).toHaveCount(0);
});

test("the headline names a single public site without showing its host", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.goto("/");
  await expect(page.locator("#say")).toHaveText("landing had 142 visitors in the last 24 hours.");
  await expect(page.locator("[data-site-card] .s-name")).toHaveText("landing");
});

test("a site row carries the canister query parameter", async ({ page }) => {
  await page.goto(`/?canister=${CANISTER}`);
  await expect(page.getByRole("link", { name: "Add site" })).toHaveAttribute(
    "href",
    `/settings/?canister=${CANISTER}#add-site`,
  );
  await page.getByRole("link", { name: "landing, 142 visitors in the last 24 hours" }).click();
  await expect(page).toHaveURL(new RegExp(`/site/\\?id=landing&canister=${CANISTER}$`));
});

test("/sites/?id=landing redirects to /site/?id=landing", async ({ page }) => {
  await page.goto("/sites/?id=landing");
  await expect(page).toHaveURL(/\/site\/\?id=landing$/);
  await expect(page.getByRole("button", { name: "30 days", exact: true })).toBeVisible();
});
