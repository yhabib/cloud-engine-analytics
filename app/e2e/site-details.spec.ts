import { readFile } from "node:fs/promises";
import { expect, test } from "./helpers.ts";

test("Systems details show the full report and keep keyboard focus in the dialog", async ({ page }) => {
  // A wide panel shows each of the 7 systems and has no foot link. A narrow one shows 6.
  await page.setViewportSize({ width: 880, height: 900 });
  await page.goto("/site/?id=landing");
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const panel = page.locator("#ledger-panel-systems");
  await expect(panel.locator(".ledger-row")).toHaveCount(7);

  const trigger = page.getByRole("button", { name: /^All \d+ systems$/ });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Systems" });
  const search = dialog.getByRole("searchbox", { name: "Search" });
  const rows = dialog.locator("tbody").getByRole("row");
  const status = dialog.getByRole("status");
  await expect(rows).toHaveCount(7);
  await expect(status).toHaveText("7 of 7 rows");
  await expect(search).toBeFocused();

  const windowsShare = await rows.filter({ hasText: "Windows" }).getByRole("cell").last().textContent();
  await search.pressSequentially("WIN");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Windows");
  await expect(rows.first().getByRole("cell").last()).toHaveText(windowsShare ?? "");
  await expect(status).toHaveText("1 of 7 rows");

  const download = dialog.getByRole("button", { name: "Download CSV" });
  const close = dialog.getByRole("button", { name: "Close" });
  // The rows are a scroll region, so the keyboard can scroll them.
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("region", { name: "Systems: all rows" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(download).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(search).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(search).toBeFocused();
  await expect(status).toHaveText("7 of 7 rows");
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("Systems CSV downloads the filtered rows with unfiltered shares", async ({ page }) => {
  // A wide panel shows each of the 7 systems and has no foot link. A narrow one shows 6.
  await page.setViewportSize({ width: 880, height: 900 });
  await page.goto("/site/?id=landing");
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  await page.getByRole("button", { name: /^All \d+ systems$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Systems" });
  await dialog.getByRole("searchbox", { name: "Search" }).fill("freebsd");
  await expect(dialog.getByRole("status")).toHaveText("1 of 7 rows");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^landing-systems-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(await readFile(await download.path(), "utf8")).toBe("\uFEFFSystem,Visitors,Share (%)\r\nFreeBSD,20,2\r\n");
});

test("Languages shows language names, and no foot link when the panel shows each row", async ({ page }) => {
  await page.goto("/site/?id=landing");
  await page.getByRole("tab", { name: "Languages" }).click();
  const panel = page.getByRole("tabpanel", { name: "Languages" });
  await expect(panel.locator(".ledger-key")).toHaveText(["English", "German", "French"]);
  await expect(page.locator(".ledger-section--locations .ledger-more")).toHaveCount(0);
});

test("Events details list the events and download them as CSV", async ({ page }) => {
  await page.goto("/site/?id=landing");
  const panel = page.locator(".ledger-events");
  const trigger = panel.getByRole("button", { name: "Details", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Events" });
  const rows = dialog.locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "signup" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "download" })).toHaveCount(1);

  await dialog.getByRole("searchbox", { name: "Search" }).fill("sign");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("signup");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^landing-events-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(await readFile(await download.path(), "utf8")).toMatch(/^﻿Event,Times,Share \(%\)\r\n/);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("Entry pages details list the entries, search them and name the CSV", async ({ page }) => {
  // The link shows only for a list that is longer than the panel.
  await page.addInitScript(() => localStorage.setItem("e2e-more-pages", "7"));
  await page.goto("/site/?id=landing");
  await page.getByRole("tab", { name: "Entry pages", exact: true }).click();
  await page.getByRole("button", { name: "All 10 entry pages", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Entry pages" });
  await expect(dialog.getByRole("columnheader", { name: "Page" })).toBeVisible();
  await expect(dialog.getByRole("columnheader", { name: "Entries" })).toBeVisible();
  await expect(dialog.getByRole("columnheader", { name: "Share", exact: true })).toBeVisible();
  const rows = dialog.locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(10);
  await dialog.getByRole("searchbox", { name: "Search" }).fill("docs");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("/docs/");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^landing-entry-pages-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("the chart shows no tip while a dialog is open", async ({ page }) => {
  // A wide panel shows each of the 7 systems and has no foot link. A narrow one shows 6.
  await page.setViewportSize({ width: 880, height: 900 });
  await page.goto("/site/?id=landing");
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  await page.getByRole("button", { name: /^All \d+ systems$/ }).click();
  await expect(page.getByRole("dialog", { name: "Systems" })).toBeVisible();
  const box = await page.locator("#plot").getByRole("img").boundingBox();
  if (!box) throw new Error("Chart has no bounds");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#plot .plot-tip")).toHaveCount(0);
});
