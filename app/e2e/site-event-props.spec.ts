import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

test("event properties: select an event, read a tab, filter by a value and open Details", async ({ page }) => {
  await page.goto(SITE);
  const events = page.locator(".ledger-events");
  await events.getByRole("button", { name: "Select signup", exact: true }).click();

  const props = page.locator(".ledger-section--event-props");
  await expect(props.getByRole("heading", { name: "Properties of signup", exact: true })).toBeVisible();
  await props.getByRole("tab", { name: "plan", exact: true }).click();
  const panel = props.getByRole("tabpanel", { name: "plan" });
  await expect(panel.getByText("pro", { exact: true })).toBeVisible();
  await expect(panel).toContainText("4");
  await expect(panel).toContainText("3 visitors");
  await expect(panel).toContainText("2 visitors");

  await props.getByRole("button", { name: "Details", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("cell", { name: "pro", exact: true })).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "free", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await panel.getByRole("button", { name: "pro", exact: true }).click();
  const bar = page.getByRole("region", { name: "Filters" });
  await expect(bar).toContainText("plan");
  await expect(bar).toContainText("pro");
  await expect(page).toHaveURL(/f\.prop\.plan=pro/);
});

test("event properties: an event without properties says so", async ({ page }) => {
  await page.goto(`${SITE}&range=today`);
  await page.locator(".ledger-events").getByRole("button", { name: "Select download", exact: true }).click();
  await expect(page.locator(".ledger-events").getByRole("button", { name: "Select download" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { name: /^Properties of/ })).toHaveCount(0);
  await expect(page.getByText("download has no properties in this period.")).toBeVisible();
});

test("one day has no trend: the button of an event has no chart, and Realtime has no button", async ({ page }) => {
  await page.goto(`${SITE}&range=today`);
  const button = page.locator(".ledger-events").getByRole("button", { name: "Select signup", exact: true });
  await expect(button).toHaveAttribute("title", "Show the properties of signup");
  const icon = await button.innerHTML();
  await button.click();
  await expect(page.getByRole("heading", { name: "Properties of signup", exact: true })).toBeVisible();
  await expect(page.locator(".ledger-trend")).toHaveCount(0);

  await page.goto(`${SITE}&range=7d`);
  await expect(button).toHaveAttribute("title", "Select signup");
  expect(await button.innerHTML()).not.toBe(icon);

  await page.goto(`${SITE}&range=realtime`);
  await expect(page.locator(".ledger-events .ledger-row").first()).toBeVisible();
  await expect(button).toHaveCount(0);
});

test("a phone shows the whole name of an event", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const range of ["7d", "realtime"]) {
    await page.goto(`${SITE}&range=${range}`);
    const names = page.locator(".ledger-events .ledger-key span");
    await expect(names.first()).toBeVisible();
    // The longest name that fits two lines of the column.
    for (const text of ["signup:free", "checkout_completed"]) {
      const cut = await names.first().evaluate((el, t) => {
        el.textContent = t;
        const row = el.closest(".ledger-row")!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return el.scrollWidth > el.clientWidth || box.top < row.top || box.bottom > row.bottom;
      }, text);
      expect(cut, `${range}: ${text}`).toBe(false);
    }
  }
});
