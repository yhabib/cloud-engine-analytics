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

test("event properties: an event without properties shows no block", async ({ page }) => {
  await page.goto(SITE);
  await page.locator(".ledger-events").getByRole("button", { name: "Select download", exact: true }).click();
  await expect(page.locator(".ledger-events").getByRole("button", { name: "Select download" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { name: /^Properties of/ })).toHaveCount(0);
});
