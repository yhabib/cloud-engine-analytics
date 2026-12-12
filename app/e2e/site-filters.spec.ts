import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

const tile = (page: import("@playwright/test").Page) =>
  page
    .getByRole("group", { name: "Metrics" })
    .getByRole("button", { name: /^Visitors / })
    .locator(".metric-num");
const filters = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Filters" });

test("a row filters the report, the address keeps it and the chip removes it", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  await expect(filters(page)).toHaveCount(0);
  await expect(tile(page)).not.toHaveText("");
  const before = Number((await tile(page).textContent())?.replace(/\D/g, ""));
  expect(before).toBeGreaterThan(0);

  await page.getByRole("button", { name: "/docs/", exact: true }).first().click();
  const bar = filters(page);
  await expect(bar).toContainText("Page");
  await expect(bar).toContainText("/docs/");
  await expect(page).toHaveURL(/f\.path=%2Fdocs%2F/);
  await expect(async () => {
    const after = Number((await tile(page).textContent())?.replace(/\D/g, ""));
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0);
  }).toPass();

  await page.reload();
  await expect(filters(page)).toContainText("/docs/");

  await page.getByRole("button", { name: "Remove filter Page /docs/" }).click();
  await expect(filters(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/f\.path/);
  await expect(async () => {
    expect(Number((await tile(page).textContent())?.replace(/\D/g, ""))).toBe(before);
  }).toPass();
});

test("filters over a long range show the 90 days notice", async ({ page }) => {
  await page.goto(`${SITE}&range=12m&f.browser=Firefox`);
  const bar = filters(page);
  await expect(bar).toContainText("Browser");
  await expect(bar).toContainText("Firefox");
  await expect(bar.getByText("Filters use the last 90 days. Remove the filters to see older days.")).toBeVisible();
});

test("an invalid filter shows no filter bar", async ({ page }) => {
  await page.goto(`${SITE}&range=30d&f.nope=x`);
  await expect(tile(page)).toBeVisible();
  await expect(filters(page)).toHaveCount(0);
});

test("Realtime hides the filter bar and keeps the filter in the address", async ({ page }) => {
  await page.goto(`${SITE}&range=realtime&f.path=/docs/`);
  await expect(page.locator(".ledger-window")).toBeVisible();
  await expect(filters(page)).toHaveCount(0);
  await expect(page).toHaveURL(/f\.path=/);
});

test("the row button and the remove button work with the keyboard", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  const row = page.getByRole("button", { name: "/docs/", exact: true }).first();
  await row.focus();
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  const remove = page.getByRole("button", {
    name: "Remove filter Page /docs/",
  });
  await expect(remove).toBeVisible();
  await remove.focus();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(filters(page)).toHaveCount(0);
});

async function clickValue(row: import("@playwright/test").Locator) {
  // The button is stretched over the row, so click the point of the value cell.
  await row.scrollIntoViewIfNeeded();
  const box = (await row.locator(".ledger-value").boundingBox())!;
  await row.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("a click on the value of a row filters, the row is pressed and a second click removes it", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "/docs/", exact: true }) })
    .first();
  await clickValue(row);
  await expect(page).toHaveURL(/f\.path=%2Fdocs%2F/);
  const pressed = page.getByRole("button", { name: "/docs/", exact: true }).first();
  await expect(pressed).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".ledger-check")).toBeVisible();
  await clickValue(row);
  await expect(page).not.toHaveURL(/f\.path/);
  await expect(row.locator(".ledger-check")).toHaveCount(0);
});
