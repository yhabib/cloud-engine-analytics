import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

// Fixture time zones: Europe/Zurich, America/New_York, Asia/Tokyo, Europe/Paris, and more.
test("the map fills the countries of the fixture", async ({ page }) => {
  await page.goto(SITE);
  const map = page.locator(".map");
  await expect(map.getByRole("group", { name: /Map of visitors by country/ })).toBeVisible();
  await expect(map.locator(".map-country--on")).not.toHaveCount(0);
  for (const code of ["CH", "US", "JP", "FR"]) {
    await expect(map.locator(`.map-country--on[data-code="${code}"]`)).toHaveCount(1);
  }
  await expect(map.locator('.map-country[data-code="BR"]')).not.toHaveClass(/map-country--on/);
  await expect(map.locator(".map-readout")).toHaveText("");
});

test("hovering a country shows its readout", async ({ page }) => {
  await page.goto(SITE);
  const switzerland = page.locator('.map-country--on[data-code="CH"]');
  const readout = page.locator(".map-readout");
  await switzerland.hover();
  await expect(readout).toHaveText("Switzerland: 240 visitors");
  await page.mouse.move(0, 0);
  await expect(readout).toHaveText("");
});

test("focusing a country shows its readout", async ({ page }) => {
  await page.goto(SITE);
  const japan = page.locator('.map-country--on[data-code="JP"]');
  await expect(japan).toHaveAttribute("aria-label", "Japan: 120 visitors");
  await japan.focus();
  await expect(page.locator(".map-readout")).toHaveText("Japan: 120 visitors");
  await japan.blur();
  await expect(page.locator(".map-readout")).toHaveText("");
});

test("the Countries tab shows the list", async ({ page }) => {
  await page.goto(SITE);
  const tablist = page.getByRole("tablist", { name: "Countries", exact: true });
  await expect(tablist.getByRole("tab", { name: "Map" })).toHaveAttribute("aria-selected", "true");
  await tablist.getByRole("tab", { name: "Countries", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  await expect(panel).toBeVisible();
  const keys = panel.locator(".ledger-row .ledger-key");
  await expect(keys.first()).toHaveText(/Switzerland/);
  await expect(panel.locator(".ledger-row", { hasText: "Japan" }).locator(".ledger-value")).toHaveText("120");
  await expect(page.getByText("Approximate, from the time zone.")).toBeVisible();
});

test("at 360 px the map fits the width", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(SITE);
  const svg = page.locator(".map-svg");
  await expect(svg).toBeVisible();
  const box = await svg.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.height).toBeGreaterThan(50);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("the world map loads in a lazy JS chunk", async ({ page }) => {
  const jsUrls: string[] = [];
  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname.endsWith(".js")) jsUrls.push(pathname);
  });
  const res = await page.goto(SITE);
  const html = await res?.text();
  expect(html).not.toMatch(/WorldMap/i);
  await expect(page.locator(".map-country--on")).not.toHaveCount(0);
  const entryIndex = jsUrls.findIndex((url) => /\/assets\/site-.*\.js$/.test(url));
  const mapIndex = jsUrls.findIndex((url) => /\/assets\/WorldMap-.*\.js$/i.test(url));
  expect(entryIndex).toBeGreaterThanOrEqual(0);
  expect(mapIndex).toBeGreaterThan(entryIndex);
});
