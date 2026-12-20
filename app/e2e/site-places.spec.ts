import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

// Fixture time zones: Europe/Zurich, America/New_York, Asia/Tokyo, Europe/Paris, and more.
test("the map fills the countries of the fixture", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const map = page.locator(".map");
  await expect(map.getByRole("group", { name: /Map of visitors by country/ })).toBeVisible();
  await expect(map.locator(".map-country--on")).not.toHaveCount(0);
  for (const code of ["CH", "US", "JP", "FR"]) {
    await expect(map.locator(`.map-country--on[data-code="${code}"]`)).toHaveCount(1);
  }
  await expect(map.locator('.map-country[data-code="BR"]')).not.toHaveClass(/map-country--on/);
  const fill = await map.locator('.map-country--on[data-code="CH"]').evaluate((el) => getComputedStyle(el).fill);
  expect(fill).not.toBe("none");
  await expect(map.locator(".map-tip")).not.toHaveClass(/map-tip--show/);
});

test("hovering a country shows its tooltip", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const tip = page.locator(".map-tip");
  await page.locator('.map-country--on[data-code="CH"]').hover();
  await expect(tip).toHaveClass(/map-tip--show/);
  await expect(tip).toHaveText(/^Switzerland 240 visitors, \d+%$/);
  await expect(tip.locator("b")).toHaveText("Switzerland");
  await page.mouse.move(0, 0);
  await expect(tip).not.toHaveClass(/map-tip--show/);
});

test("focusing a country shows its tooltip", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const japan = page.locator('.map-country--on[data-code="JP"]');
  await expect(japan).toHaveAttribute("aria-label", "Japan: 120 visitors");
  await japan.focus();
  await expect(page.locator(".map-tip")).toHaveText(/^Japan 120 visitors, \d+%$/);
  await expect(page.locator(".map-sr")).toHaveText(/^Japan: 120 visitors/);
  await japan.blur();
  await expect(page.locator(".map-tip")).not.toHaveClass(/map-tip--show/);
});

test("the legend shows the range and the hint", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const legend = page.locator(".map-legend");
  await expect(legend).toContainText("240 visitors");
  await expect(legend).toContainText("Click a country to filter");
});

test("clicking a country filters the lists and a second click removes it", async ({ page }) => {
  await page.goto(SITE);
  // The list stays in the page, hidden, while the Map tab shows.
  const list = page.locator("#ledger-panel-countries");
  await expect(list.locator(".ledger-row").nth(1)).toBeVisible();
  const before = await list.locator(".ledger-row").count();
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const ch = page.locator('.map-country--on[data-code="CH"]');
  await ch.click();
  await expect(ch).toHaveClass(/map-country--pressed/);
  await expect(page.getByRole("button", { name: /^Remove filter/ }).first()).toBeVisible();
  await expect(list.locator(".ledger-row")).toHaveCount(1);
  expect(before).toBeGreaterThan(1);
  await ch.click();
  await expect(ch).not.toHaveClass(/map-country--pressed/);
  await expect(list.locator(".ledger-row")).toHaveCount(before);
});

test("Locations has the tabs Countries, Map and Languages", async ({ page }) => {
  await page.goto(SITE);
  const tablist = page.getByRole("tablist", { name: "Locations", exact: true });
  await expect(tablist.getByRole("tab")).toHaveText(["Countries", "Map", "Languages"]);
  await expect(tablist.getByRole("tab", { name: "Countries", exact: true })).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".ledger-row .ledger-key").first()).toHaveText(/Switzerland/);
  await expect(panel.locator(".ledger-row", { hasText: "Japan" }).locator(".ledger-value")).toHaveText("120");
  await expect(panel.getByText("Approximate, from the time zone.")).toBeVisible();
  // The time zone gives a country for each visitor, so no count of known countries shows.
  await expect(page.locator("[data-countries-known]")).toHaveCount(0);
  await tablist.getByRole("tab", { name: "Languages" }).click();
  await expect(page.getByRole("tabpanel", { name: "Languages" }).locator(".ledger-key").first()).toHaveText("English");
  await expect(panel).toBeHidden();
});

test("at 360 px the map fits the width", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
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
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  await expect(page.locator(".map-country--on")).not.toHaveCount(0);
  const entryIndex = jsUrls.findIndex((url) => /\/assets\/site-.*\.js$/.test(url));
  const mapIndex = jsUrls.findIndex((url) => /\/assets\/WorldMap-.*\.js$/i.test(url));
  expect(entryIndex).toBeGreaterThanOrEqual(0);
  expect(mapIndex).toBeGreaterThan(entryIndex);
});

test("the map code loads only when the Map tab gets the pointer or opens", async ({ page }) => {
  const chunks: string[] = [];
  page.on("request", (request) => {
    if (/WorldMap/.test(request.url())) chunks.push(request.url());
  });
  await page.goto("/site/?id=landing");
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(chunks).toHaveLength(0);

  const tab = page.getByRole("tab", { name: "Map" });
  await tab.hover();
  await expect.poll(() => chunks.length).toBe(1);
  await tab.click();
  await expect(page.locator(".map-svg path").first()).toBeVisible();
});
