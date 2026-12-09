import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const NOW = new Date("2026-12-06T15:00:40Z");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "e2e-time-zones",
      JSON.stringify({
        landing: {
          zone: "Pacific/Auckland",
          offsets: [
            { from: 1790431200, minutes: 780 },
            { from: 1806760800, minutes: 720 },
          ],
          setAt: null,
          since: 20788,
        },
      }),
    ),
  );
  await page.clock.setFixedTime(NOW);
});

test("the custom range dialog starts at today of the site", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("button", { name: /last 30 days/ }).click();
  await page.getByRole("menuitemradio", { name: /^Custom range/ }).click();
  const dialog = page.getByRole("dialog", { name: "Custom range" });
  await expect(dialog.getByLabel("To")).toHaveValue("2026-12-07");
  await expect(dialog.getByLabel("To")).toHaveAttribute("max", "2026-12-07");
  await expect(dialog.getByText("Dates are in Pacific/Auckland.")).toBeVisible();
});

test("12 months says the days are in the zone of the site and the older ones in UTC", async ({ page }) => {
  await page.goto(`${SITE}&range=12m`);
  await expect(page.locator("#zone-note")).toHaveText("Days are in Pacific/Auckland.");
  await expect(page.locator("#zone-note-older")).toHaveText("Days before Dec 1, 2026 are in UTC.");
});

test("Today labels its hours in the zone of the site", async ({ page }) => {
  await page.goto(`${SITE}&range=today`);
  await expect(page.locator("#zone-note")).toHaveText("Hours and days are in Pacific/Auckland.");
  await expect(page.locator("#zone-note-older")).toHaveCount(0);
  await expect(page.locator("#axis .plot-axis-label").first()).toHaveText("00:00");
  await expect(page.getByRole("img", { name: /^Visitors for each hour \(Pacific\/Auckland\)/ })).toBeVisible();
});
