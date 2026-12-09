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
          offsets: [{ from: 0, minutes: 780 }],
          setAt: null,
          since: 20791,
        },
      }),
    ),
  );
  await page.clock.setFixedTime(NOW);
});

test("a range inside the raw hits shows the days before since in the new zone", async ({ page }) => {
  await page.goto(`${SITE}&range=7d`);
  await expect(page.locator("#zone-note")).toHaveText("Days are in Pacific/Auckland.");
  await expect(page.locator("#zone-note-older")).toHaveCount(0);
  await expect(page.getByText(/Days before .* are in UTC\./)).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Engagement" })).toHaveCount(0);
});

test("a range that starts before the raw hits keeps the line about UTC days", async ({ page }) => {
  await page.goto(`${SITE}&range=12m`);
  await expect(page.locator("#zone-note-older")).toHaveText(/^Days before .* are in UTC\.$/);
});
