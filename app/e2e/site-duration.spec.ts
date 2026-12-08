import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const NOW = new Date("2026-12-06T15:00:40Z");

test("visit duration tile is sixth, selects the chart metric, and shows the counted-from note on 30d", async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d`);

  const row = page.getByRole("group", { name: "Metrics" });
  const tiles = row.locator("[data-metric]");
  await expect(tiles).toHaveCount(6);
  await expect(tiles.nth(4)).toHaveAttribute("data-metric", "bounce-rate");
  await expect(tiles.nth(5)).toHaveAttribute("data-metric", "visit-duration");

  const tile = tiles.nth(5);
  await expect(tile.locator(".metric-label")).toHaveText("Visit duration");
  await expect(tile.locator(".metric-num")).toHaveText(/^\d+m \d+s$/);

  const note = page.locator("[data-duration-note]");
  await expect(note).toBeVisible();
  await expect(note).toContainText("Visit duration is counted from Nov 23, 2026.");

  await tile.click();
  await expect(page).toHaveURL(/metric=visit-duration/);
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("img", { name: /^Visit duration for each day/ })).toBeVisible();
  // One bar per day that has a duration row (14 days in the 30-day fixture).
  await expect(page.locator("#plot rect.plot-bar")).toHaveCount(14);
});

test("visit duration tile is a plain tile without sparkline on Today and not offered in the metric menu", async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=today`);

  const row = page.getByRole("group", { name: "Metrics" });
  const tile = row.locator('[data-metric="visit-duration"]');
  await expect(tile).toBeVisible();
  expect(await tile.evaluate((el) => el.tagName)).toBe("DIV");
  await expect(tile).not.toHaveAttribute("aria-pressed", /.*/);
  await expect(tile.locator(".sparkline")).toHaveCount(0);
  await expect(tile.locator(".metric-change")).toHaveCount(0);
  await expect(tile.locator(".metric-num")).toHaveText(/^\d+m \d+s$/);

  await page
    .locator("#say")
    .getByRole("button", { name: /visitors/ })
    .click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: /^Visit duration/ })).toHaveCount(0);
});

test("a site with no duration rows shows a dash", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto("/site/?id=shop&range=30d");

  const tile = page.locator('[data-metric="visit-duration"]');
  await expect(tile.locator(".metric-num")).toHaveText("–");
  await expect(page.locator("[data-duration-note]")).toHaveCount(0);
});
