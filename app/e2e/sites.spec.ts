import { expect, step, test } from "./helpers.ts";

const CANISTER = "ryjl3-tyaaa-aaaaa-aaaba-cai";

test("sites list shows fixture sites and totals", async ({ page }) => {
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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sites");
    const summary = page.locator("[data-sites-summary]");
    await expect(summary).toHaveText("2 sites, 190 visitors in the last 24 hours.▼ Down 2% on the 24 hours before");
    await expect(summary.locator('[data-change="down"]')).toHaveCSS("color", "rgb(192, 48, 31)");
    await expect(page.locator(".dash-sky, .say-h1")).toHaveCount(0);
    await expect(landing.locator("[data-change]")).toHaveText("▼ Down 3%");
  });
});

test("four sites: / focuses the search, and it filters the list", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-ledger-sites", "1"));
  await page.goto("/");
  await expect(page.locator("[data-site-card]")).toHaveCount(4);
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
    await expect(page.locator("[data-site-card]")).toHaveCount(4);
  });
});

test("a search text does not filter the short list that shows after a sign-out", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-ledger-sites", "1"));
  await page.goto("/");
  await page.getByLabel("Search sites").fill("shop");
  await expect(page.locator("[data-site-card]")).toHaveCount(1);
  await page.getByRole("button", { name: /^Account:/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByLabel("Search sites")).toHaveCount(0);
  await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
  await expect(page.locator("[data-site-none]")).toHaveCount(0);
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
  await expect(newSite.getByText("No visits in the last 8 days.")).toBeVisible();
  await newSite.getByRole("button", { name: "Copy" }).click();
  await expect(newSite.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('data-site-id="beta"');

  await sort.getByRole("button", { name: "Most visitors" }).click();
  await expect(rows).toHaveText(["landing", "shop", "retired", "beta"]);
});

const QUIET = { "e2e-quiet-sites": "1" };
const VISITORS: { name: string; owner: boolean; seed: Record<string, string> }[] = [
  { name: "an owner", owner: true, seed: QUIET },
  { name: "a viewer", owner: false, seed: { ...QUIET, "e2e-viewer": "landing" } },
  { name: "a signed-out visitor", owner: false, seed: { ...QUIET, "e2e-signed-out": "1" } },
];
for (const { name, owner, seed } of VISITORS) {
  test(`quiet sites: ${name} sees ${owner ? "one flag, on the site with many views before" : "no flag"}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    }, seed);
    await page.goto("/");
    const card = (id: string) => page.locator(`[data-site-card="${id}"]`);
    await expect(card("busy")).toBeVisible();

    await expect(page.locator("[data-silent-flag]")).toHaveCount(owner ? 1 : 0);
    if (owner) {
      await expect(card("busy").locator("[data-silent-flag]")).toHaveAttribute(
        "title",
        "20 or more page views in the 24 hours before, none in the last 24 hours. Check the tag.",
      );
    }
    const normal = owner ? ["small", "older"] : ["busy", "small", "older"];
    for (const id of normal) {
      await expect(card(id).locator(".s-name")).toHaveText(owner ? `${id}${id}.example` : id);
      await expect(card(id).locator(".s-spark")).toBeVisible();
      await expect(card(id).locator(".s-cell.big")).toHaveText("0");
      await expect(card(id).locator("[data-change]")).toHaveText(id === "older" ? "0%" : "▼ Down 100%");
    }

    const unseen = page.locator(".s-list li", { has: card("unseen") });
    await expect(page.getByText("No visits in the last 8 days.")).toHaveCount(1);
    await expect(unseen).toContainText("No visits in the last 8 days.");
    await expect(unseen.locator("code")).toContainText('data-site-id="unseen"');
    await expect(unseen.getByRole("button", { name: "Copy" })).toBeVisible();

    const calls = await page.evaluate(
      () => (window as unknown as { __e2eOverviewCalls: { from: number; to: number }[] }).__e2eOverviewCalls,
    );
    expect(calls.map(({ from, to }) => to - from + 1)).toEqual([192]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}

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

  await page.getByRole("heading", { name: "Sites" }).hover();
  await expect(page.locator(".s-head")).toContainText("Visitors per hour, last 24 hours");
  await expect(rows.locator(".s-cell.big")).toHaveText(["142", "48"]);
  await landingBars.dispatchEvent("pointermove", { pointerType: "touch", clientX: box.x + 10 });
  await expect(page.locator(".s-head .hour")).toHaveCount(0);
});

test("a visitor sees a single public site without its host, and no Add site button", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.goto("/");
  await expect(page.locator("[data-sites-summary]")).toContainText("1 site, 142 visitors in the last 24 hours.");
  await expect(page.locator("[data-site-card] .s-name")).toHaveText("landing");
  await expect(page.getByRole("link", { name: "Add site" })).toHaveCount(0);
});

test("few sites: the list is a panel with one Add site link, no search and no sort", async ({ page }) => {
  await page.goto(`/?canister=${CANISTER}`);
  const panel = page.locator(".sites-panel");
  await expect(panel.locator("[data-site-card]")).toHaveCount(2);
  await expect(panel).toHaveCSS("border-top-left-radius", "12px");
  await expect(panel).toHaveCSS("border-top-width", "1px");
  await expect(page.locator("main").getByRole("link", { name: /^add (a )?site$/i })).toHaveCount(1);
  await expect(page.getByLabel("Search sites")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Sort sites" })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/cycles|memory/i);
});

test("the hour bars use the data colour", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-ledger-sites", "1"));
  await page.goto("/");
  await expect(page.locator("[data-site-card]")).toHaveCount(4);
  const data = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--dash-data)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(page.locator('[data-site-card="landing"] .s-spark rect').first()).toHaveCSS("fill", data);
  await expect(page.locator('[data-site-card="shop"] [data-change]')).toHaveText("0%");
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

test("the sites page gets the start code of the site page while it is idle", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-site-card]").first()).toBeVisible();
  const links = page.locator('head link[rel="prefetch"][as="script"]');
  await expect(links.first()).toHaveAttribute("href", /^\/assets\/.+\.js$/);
  const hrefs = await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  expect(hrefs.some((href) => /\/assets\/site-/.test(href ?? ""))).toBe(true);
});
