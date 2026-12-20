import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const NOW = new Date("2026-12-06T15:00:40Z");

test("By hour shows the last 7 days as a grid and keeps the choice in the address", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(SITE);
  const view = page.getByRole("group", { name: "Chart view" });
  await expect(view.getByRole("button", { name: "Over time" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#heat")).toHaveCount(0);

  await view.getByRole("button", { name: "By hour" }).click();
  await expect(page).toHaveURL(/view=hours/);
  const grid = page.locator("#heat table");
  await expect(grid.locator("tbody tr")).toHaveCount(7);
  await expect(grid.locator("tbody td")).toHaveCount(7 * 24);
  await expect(grid.locator("tbody th")).toHaveText([
    "Mon Nov 30",
    "Tue Dec 1",
    "Wed Dec 2",
    "Thu Dec 3",
    "Fri Dec 4",
    "Sat Dec 5",
    "Sun Dec 6",
  ]);
  await expect(page.locator(".plot-chart, .plot-axis, #change, #plot-legend")).toHaveCount(0);
  await expect(page.locator("#heat-caption")).toHaveText("Last 7 days. The canister keeps hours for 8 days.");

  // The stub has 9 visitors 47 hours ago: Dec 4, 16:00.
  const cell = grid.locator("tbody tr").nth(4).locator("td").nth(16);
  await expect(cell).toHaveAttribute("title", "Fri Dec 4, 16:00 to 17:00, 9 visitors");
  await expect(cell).toHaveAttribute("aria-label", "Fri Dec 4, 16:00 to 17:00, 9 visitors");
  // The hours after now have no colour step.
  await expect(grid.locator("tbody tr").nth(6).locator("td.is-future")).toHaveCount(8);
  await expect(grid.locator("tbody tr").nth(6).locator("td").nth(16)).toHaveAttribute(
    "title",
    "Sun Dec 6, 16:00 to 17:00, not yet",
  );

  // The view does not depend on the period.
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await expect(page).toHaveURL(/range=7d.*view=hours|view=hours.*range=7d/);
  await expect(grid.locator("tbody td")).toHaveCount(7 * 24);

  await page.reload();
  await expect(page.locator("#heat tbody tr")).toHaveCount(7);
  await view.getByRole("button", { name: "Over time" }).click();
  await expect(page).not.toHaveURL(/view=/);
  await expect(page.locator(".plot-chart")).toBeVisible();
});

test("the cells use the data colour in steps", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&view=hours`);
  const colour = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(page.locator("#heat td.heat-4").first()).toBeVisible();
  expect(await colour("#heat td.heat-4")).toBe("rgb(52, 81, 209)");
  expect(await colour("#heat-scale .heat-1")).not.toBe(await colour("#heat-scale .heat-4"));
  await expect(page.locator("#heat-scale i")).toHaveCount(5);
});

test("Realtime has no By hour view, and a filter turns it off", async ({ page }) => {
  await page.goto(`${SITE}&view=hours&range=realtime`);
  await expect(page.locator(".plot-chart")).toBeVisible();
  await expect(page.getByRole("group", { name: "Chart view" })).toHaveCount(0);
  await expect(page.locator("#heat")).toHaveCount(0);

  await page.goto(`${SITE}&view=hours&f.path=/docs/`);
  await expect(page.locator(".plot-chart")).toBeVisible();
  await expect(page.locator("#heat")).toHaveCount(0);
  const view = page.getByRole("group", { name: "Chart view" });
  await expect(view.getByRole("button", { name: "Over time" })).toHaveAttribute("aria-pressed", "true");
  const byHour = view.getByRole("button", { name: "By hour" });
  await expect(byHour).toBeDisabled();
  await expect(byHour).toHaveAttribute("title", "Not with a filter");
  await expect(page.locator("#heat")).toHaveCount(0);
});

test("the grid fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}&view=hours`);
  await expect(page.getByRole("group", { name: "Chart view" })).toBeVisible();
  await expect(page.locator("#heat tbody td")).toHaveCount(7 * 24);
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});
