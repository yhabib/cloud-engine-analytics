import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const row = (key: string, views: number) => ({
  key,
  views,
  sessions: views,
  visitors: views,
});

test("with IP countries for half of the visitors or more the countries come from the IP", async ({ page }) => {
  await page.addInitScript(
    (rows) => {
      localStorage.setItem("e2e-countries", JSON.stringify(rows));
    },
    [row("FR", 600), row("DE", 400), row("(none)", 50)],
  );
  await page.goto(SITE);

  const countries = page.getByRole("tabpanel", { name: "Countries", exact: true });
  // The visitors with no country are not a row. One line counts the known ones.
  await expect(countries.locator("[data-countries-known]")).toHaveText(
    "Countries are known for 1,000 of 1,773 visitors.",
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

test("with IP countries for less than half of the visitors the countries come from the time zone", async ({ page }) => {
  await page.addInitScript(
    (rows) => {
      localStorage.setItem("e2e-countries", JSON.stringify(rows));
    },
    [row("FR", 300), row("DE", 200)],
  );
  await page.goto(SITE);
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  // The list of the time zone source covers each visitor: no line counts the known ones, and no note names the source.
  await expect(panel.locator(".ledger-row .ledger-key").first()).toHaveText(/Switzerland/);
  await expect(panel.locator(".ledger-note")).toHaveCount(0);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  await expect(page.locator('.map .map-country--on[data-code="CH"]')).toHaveCount(1);
  await expect(page.locator('.map .map-country--on[data-code="DE"]')).toHaveCount(0);
  await page.getByRole("tab", { name: "Countries", exact: true }).click();
  await panel.getByRole("button", { name: "Switzerland", exact: true }).click();
  await expect(page).toHaveURL(/f\.timeZone=/);
  await expect(page).not.toHaveURL(/f\.country=/);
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

test("with a filter on Unknown and a click on a country row, each chip opens its own filter", async ({ page }) => {
  // Most visitors have no IP country, so the rows come from the time zone.
  await page.addInitScript(
    (rows) => {
      localStorage.setItem("e2e-countries", JSON.stringify(rows));
    },
    [row("FR", 300), row("(none)", 900)],
  );
  await page.goto(`${SITE}&f.country=(none)`);
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  await panel.getByRole("button", { name: "Switzerland", exact: true }).click();
  await expect(page).toHaveURL(/f\.timeZone=/);

  const menu = page.getByRole("dialog", { name: "Filter" });
  await page.getByRole("button", { name: "Country is Switzerland", exact: true }).click();
  await expect(menu.getByRole("tab", { name: "Country", selected: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Remove Switzerland", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Remove Unknown", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await page.getByRole("button", { name: "Country is Unknown", exact: true }).click();
  await expect(menu.getByRole("button", { name: "Remove Unknown", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Remove Switzerland", exact: true })).toHaveCount(0);

  // The menu of one chip removes only its own filter.
  await menu.getByRole("button", { name: "Remove the country filter", exact: true }).click();
  await expect(page).not.toHaveURL(/f\.country=/);
  await expect(page).toHaveURL(/f\.timeZone=/);
});

test("the map shows a country filter as on, whatever the order of its time zones", async ({ page }) => {
  await page.goto(SITE);
  await page
    .getByRole("tabpanel", { name: "Countries", exact: true })
    .getByRole("button", { name: "United States", exact: true })
    .click();
  await expect(page).toHaveURL(/f\.timeZone=/);
  const zones = new URL(page.url()).searchParams.getAll("f.timeZone");
  expect(zones.length).toBeGreaterThan(1);
  const params = new URLSearchParams(zones.reverse().map((zone) => ["f.timeZone", zone]));
  await page.goto(`${SITE}&${params}`);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const country = page.locator('.map .map-country[data-code="US"]');
  await expect(country).toHaveClass(/map-country--pressed/);
  await country.focus();
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/f\.timeZone=/);
});
