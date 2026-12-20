import { readFile } from "node:fs/promises";
import { expect, test } from "./helpers.ts";

test("Engagement shows time on page and scroll depth, with searchable CSV details", async ({ page }) => {
  await page.goto("/site/?id=landing&range=30d");
  const tabs = page.getByRole("tablist", { name: "Pages", exact: true });
  // The tabs show short texts. Their names stay "Top pages", "Entry pages" and so on.
  await expect(tabs.getByRole("tab")).toHaveText(["Top", "Entry", "Exit", "Bounce", "Engagement"]);
  await tabs.getByRole("tab", { name: "Engagement" }).click();
  const panel = page.getByRole("tabpanel", { name: "Engagement" });
  const rows = panel.getByRole("listitem");
  await expect(rows.locator(".ledger-key")).toHaveText(["/", "/docs/", "/pricing"]);
  await expect(rows.locator(".ledger-value")).toHaveText(["1m 32s", "45s", ""]);
  await expect(rows.locator(".ledger-share")).toHaveText(["64%", "75%", ""]);
  await expect(rows.first().getByLabel("Scroll depth 64%")).toBeVisible();
  await expect(rows.last().locator(".ledger-bar")).toHaveCount(0);

  // The panel shows each of the 3 pages, so it has no foot link.
  await expect(page.locator(".ledger-section--pages .ledger-more")).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("e2e-more-pages", "7"));
  await page.reload();
  await tabs.getByRole("tab", { name: "Engagement" }).click();
  await page.getByRole("button", { name: "All 10 pages", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Engagement" });
  await expect(dialog.getByRole("columnheader")).toHaveText(["Page", "Time on page", "Scroll depth (%)"]);
  const detailRows = dialog.locator("tbody").getByRole("row");
  await expect(detailRows.first().getByRole("cell")).toHaveText(["/", "1m 32s", "64%"]);
  await expect(detailRows.nth(2).getByRole("cell")).toHaveText(["/pricing", "", ""]);
  const search = dialog.getByRole("searchbox", { name: "Search" });
  await search.fill("pricing");
  await expect(dialog.getByRole("status")).toHaveText("1 of 10 rows");
  await expect(detailRows).toHaveText("/pricing");
  await search.clear();
  await expect(dialog.getByRole("status")).toHaveText("10 of 10 rows");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^landing-engagement-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(await readFile(await download.path(), "utf8")).toContain(
    "\uFEFFPage,Time on page (s),Scroll depth (%)\r\n/,92,64\r\n/docs/,45,75\r\n/pricing,,\r\n",
  );
});

test("an owner sees the setup hint when the site has no engagement data", async ({ page }) => {
  await page.goto("/site/?id=shop");
  const hint = page.locator("[data-engagement-hint]");
  await expect(hint).toHaveText("Time on page is off. Read the docs");
  await expect(hint.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", /.+/);
  await expect(page.getByRole("tab", { name: "Engagement" })).toHaveCount(0);
});

test("a viewer sees no engagement setup hint", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-viewer", "shop"));
  await page.goto("/site/?id=shop");
  await expect(page.getByRole("tab", { name: "Top pages" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Engagement" })).toHaveCount(0);
  await expect(page.locator("[data-engagement-hint]")).toHaveCount(0);
});

test("applying a path filter switches from Engagement to Top pages and keeps that selection", async ({ page }) => {
  await page.goto("/site/?id=landing&range=30d");
  const engagement = page.getByRole("tab", { name: "Engagement" });
  const topPages = page.getByRole("tab", { name: "Top pages" });
  await engagement.click();
  await page.getByRole("tabpanel", { name: "Engagement" }).getByRole("button", { name: "/docs/", exact: true }).click();
  await expect(engagement).toHaveCount(0);
  await expect(page.locator("[data-engagement-hint]")).toHaveCount(0);
  await expect(topPages).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "Remove filter Page /docs/" }).click();
  await expect(engagement).toBeVisible();
  await expect(topPages).toHaveAttribute("aria-selected", "true");
});

test("Realtime includes today's engagement data", async ({ page }) => {
  await page.goto("/site/?id=landing&range=realtime");
  await page.getByRole("tab", { name: "Engagement" }).click();
  await expect(page.getByRole("tabpanel", { name: "Engagement" })).toContainText("1m 32s");
});
