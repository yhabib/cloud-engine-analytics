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
  await expect(tile.locator(".metric-num")).toHaveText("1m 38s");
  await expect(row.locator(".sparkline")).toHaveCount(0);

  const note = page.locator("#chart-foot [data-duration-note]");
  await expect(note).toBeHidden();
  await page.getByRole("button", { name: "About these numbers" }).click();
  await expect(note).toBeVisible();
  // The rule of the two numbers that a new owner asks about.
  await expect(page.locator("#chart-info [data-metric-notes] span")).toHaveText([
    "Visit duration: the time from the first to the last page view of a visit. A visit with one page view counts as 0 seconds.",
    "Bounce rate: the share of visits with one page view.",
  ]);
  await page.keyboard.press("Escape");
  const noteText = "Visit duration is counted from Nov 23, 2026.";
  await expect(note).toHaveText(noteText);
  await expect(tile).toHaveAttribute("title", noteText);

  await tile.click();
  await expect(page).toHaveURL(/metric=visit-duration/);
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("img", { name: /^Visit duration for each day/ })).toBeVisible();
  // One point per day that has a duration row (14 days in the 30-day fixture). The other days are a gap.
  const d = await page
    .locator("#plot path.plot-line")
    .evaluateAll((paths) => paths.map((p) => p.getAttribute("d")).join(""));
  expect(d.match(/[ML]/g)?.length).toBeGreaterThanOrEqual(13);
  expect(d.match(/[ML]/g)?.length).toBeLessThanOrEqual(15);
});

test("visit duration tile is a plain tile without sparkline on Today", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=today`);

  const row = page.getByRole("group", { name: "Metrics" });
  const tile = row.locator('[data-metric="visit-duration"]');
  await expect(tile).toBeVisible();
  expect(await tile.evaluate((el) => el.tagName)).toBe("DIV");
  await expect(tile).not.toHaveAttribute("aria-pressed", /.*/);
  await expect(row.locator(".sparkline")).toHaveCount(0);
  await expect(tile.locator(".metric-change [role=img]")).toHaveCount(0);
  await expect(tile.locator(".metric-num")).toHaveText(/^(\d+s|\d+m \d{2}s|\d+h \d{2}m)$/);
});

test("a site with no duration rows shows a dash", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto("/site/?id=shop&range=30d");

  const tile = page.locator('[data-metric="visit-duration"]');
  await expect(tile.locator(".metric-num")).toHaveText("–");
  await expect(tile).not.toHaveAttribute("title", /.+/);
  await expect(page.locator("[data-duration-note]")).toHaveCount(0);
});

for (const width of [768, 1280]) {
  test(`the six tiles fit at ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${SITE}&range=30d`);

    const row = page.getByRole("group", { name: "Metrics" });
    const tiles = row.locator("[data-metric]");
    await expect(tiles).toHaveCount(6);

    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits).toBe(true);

    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    for (let i = 0; i < 6; i++) {
      const tile = tiles.nth(i);
      const box = await tile.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(rowBox!.x - 0.5);
      expect(box!.y).toBeGreaterThanOrEqual(rowBox!.y - 0.5);
      expect(box!.x + box!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 0.5);
      expect(box!.y + box!.height).toBeLessThanOrEqual(rowBox!.y + rowBox!.height + 0.5);
      const cut = await tile.locator(".metric-num").evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(cut).toBe(false);
    }
  });
}
