import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const row = (key: string, views: number) => ({
  key,
  views,
  sessions: views,
  visitors: views,
});

test("with IP countries in the range the countries come from the IP", async ({ page }) => {
  await page.addInitScript(
    (rows) => {
      localStorage.setItem("e2e-countries", JSON.stringify(rows));
    },
    [row("FR", 300), row("DE", 200), row("(none)", 50)],
  );
  await page.goto(SITE);

  const countries = page.getByRole("tabpanel", { name: "Countries", exact: true });
  // The visitors with no country are not a row. One line counts the known ones.
  await expect(countries.locator("[data-countries-known]")).toHaveText(
    "Countries are known for 500 of 1,773 visitors.",
  );
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const map = page.locator(".map");
  await expect(map.locator('.map-country--on[data-code="FR"]')).toHaveCount(1);
  await expect(map.locator('.map-country--on[data-code="DE"]')).toHaveCount(1);
  await expect(map.locator('.map-country--on[data-code="CH"]')).toHaveCount(0);

  await page.getByRole("tab", { name: "Countries", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  await expect(panel.locator(".ledger-row", { hasText: "Unknown" })).toHaveCount(0);
  await expect(panel.locator(".ledger-share")).toHaveText(["60%", "40%"]);
  await panel.getByRole("button", { name: "France", exact: true }).click();
  await expect(page).toHaveURL(/f\.country=FR/);
  await expect(page.getByRole("button", { name: "Remove filter Country France" })).toBeVisible();
});

test("without IP countries in the range the countries come from the time zone", async ({ page }) => {
  await page.goto(SITE);
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  // The panel has no note on the source of the countries.
  await expect(panel.locator(".ledger-note")).toHaveCount(0);
  await panel.getByRole("button", { name: "Switzerland", exact: true }).click();
  await expect(page).toHaveURL(/f\.timeZone=/);
  await expect(page).not.toHaveURL(/f\.country=/);
});
