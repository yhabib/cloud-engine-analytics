import { readFile } from "node:fs/promises";
import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing&range=30d";

// In the fixture a period that ended 30 days ago has other weights for its rows (stub-api.ts).
test("with a comparison the strip shows the four largest movers", async ({ page }) => {
  await page.goto(SITE);
  const strip = page.getByRole("region", { name: "What changed" });
  const movers = strip.locator("button.mover");
  await expect(movers).toHaveCount(4);
  await expect(movers).toHaveText([
    "▲ +270Page/",
    "▼ −216BrowserChrome",
    "▲ +210ScreenDesktop",
    "▲ +180Referrernews.example",
  ]);
  await expect(movers.nth(1).locator(".mover-delta")).toHaveClass(/mover-delta--down/);
  await expect(movers.first()).toHaveAttribute("title", "Page /: 540 visitors, 270 before. Show only this");
  // The strip sits between the overview and the lists.
  const box = await strip.boundingBox();
  const overview = await page.locator(".overview").first().boundingBox();
  const grid = await page.locator(".ledger-grid").boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(overview!.y + overview!.height);
  expect(box!.y + box!.height).toBeLessThanOrEqual(grid!.y);
});

test("with the comparison off the strip is not in the page", async ({ page }) => {
  await page.goto(`${SITE}&compare=off`);
  await expect(page.locator(".ledger-grid .ledger-row").first()).toBeVisible();
  await expect(page.locator(".movers")).toHaveCount(0);
});

test("an hour range and Realtime have no strip", async ({ page }) => {
  for (const range of ["today", "realtime"]) {
    await page.goto(`/site/?id=landing&range=${range}`);
    await expect(page.locator(".ledger-grid .ledger-row").first()).toBeVisible();
    await expect(page.locator(".movers")).toHaveCount(0);
  }
});

test("a click on a referrer mover adds the referrer filter", async ({ page }) => {
  await page.goto(SITE);
  await page.locator("button.mover", { hasText: "news.example" }).click();
  await expect(page).toHaveURL(/f\.referrer=news\.example/);
  await expect(page.getByRole("button", { name: /^Remove filter/ }).first()).toBeVisible();
});

test("the strip makes no call of its own", async ({ page }) => {
  await page.goto(`${SITE}&compare=off`);
  await expect(page.locator(".ledger-grid .ledger-row").first()).toBeVisible();
  const calls = () => page.evaluate(() => performance.getEntriesByType("resource").length);
  // The comparison loads the period before. The strip then draws from that answer.
  await page.goto(SITE);
  await expect(page.locator("button.mover")).toHaveCount(4);
  const before = await calls();
  await page.locator(".movers .ledger-more").hover();
  await page.waitForTimeout(300);
  // Only the code of the strip is in the list: no request follows its first paint.
  expect(await calls()).toBe(before);
});

test("All opens the full list with the dimension, and downloads it as CSV", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("region", { name: "What changed" }).getByRole("button", { name: "All" }).click();
  const dialog = page.getByRole("dialog", { name: "What changed" });
  await expect(dialog.getByRole("columnheader")).toHaveText(["Dimension", "Name", "Now", "Before", "Change"]);
  const rows = dialog.locator("tbody").getByRole("row");
  await expect(rows.first().getByRole("cell")).toHaveText(["Page", "/", "540", "270", "+270"]);
  await expect(rows.nth(1).getByRole("cell")).toHaveText(["Browser", "Chrome", "360", "576", "−216"]);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^landing-changes-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.split("\r\n").slice(0, 3)).toEqual([
    "\uFEFFDimension,Name,Now,Before,Change",
    "Page,/,540,270,270",
    "Browser,Chrome,360,576,-216",
  ]);
});

test("at 390 px the strip shows two movers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SITE);
  await expect(page.locator("button.mover")).toHaveCount(4);
  await expect(page.locator("button.mover:visible")).toHaveCount(2);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("at 390 px a strip with one sentence leaves no empty room under it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/site/?id=landing&range=12m");
  await expect(page.locator(".movers-none")).toBeVisible();
  const strip = await page.locator(".movers").boundingBox();
  const slot = await page.locator(".movers-slot").boundingBox();
  expect(slot?.height).toBe(strip?.height);
});

test("the first load keeps the room of the strip", async ({ page }) => {
  await page.goto("/site/?id=landing");
  await expect(page.locator(".mover")).toHaveCount(4);
  const strip = await page.locator(".movers-slot").boundingBox();
  await page.evaluate(() => localStorage.setItem("e2e-hold-stats", "1"));
  await page.reload();
  await expect(page.locator(".movers-slot .movers-title")).toBeVisible();
  await expect(page.locator("button.mover")).toHaveCount(0);
  const frame = await page.locator(".movers-slot").boundingBox();
  expect(frame?.height).toBe(strip?.height);
});

test("a site with no data in the period before has no strip: the chart foot says it one time", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "5"));
  await page.goto("/site/?id=landing");
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  await expect(page.locator("#change")).toHaveText(/^No data in the period before\./);
  await expect(page.locator(".movers")).toHaveCount(0);
  await expect(page.getByText("No data in the period before")).toHaveCount(1);
  // No empty room stays: the lists follow the overview.
  await expect(page.locator(".movers-slot")).toHaveCount(0);
  const gap = async () => {
    const overview = await page.locator(".overview").first().boundingBox();
    const grid = await page.locator(".ledger-grid").boundingBox();
    return grid!.y - (overview!.y + overview!.height);
  };
  expect(await gap()).toBeLessThanOrEqual(24);
  // The next load knows the shape of the report: its frame has no slot.
  await expect
    .poll(() => page.evaluate(() => Object.values(sessionStorage).some((v) => JSON.parse(v).d?.movers === 0)))
    .toBe(true);
  await page.evaluate(() => localStorage.setItem("e2e-hold-stats", "1"));
  await page.reload();
  await expect(page.locator(".ledger-rows--frame").first()).toBeVisible();
  await expect(page.locator(".movers-slot")).toHaveCount(0);
});

test("the days around a note have no strip: they have no period before", async ({ page }) => {
  const day = Math.floor(Date.now() / 86400000) - 5;
  await page.goto(`/site/?id=landing&range=note&day=${day}`);
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  await expect(page.locator(".movers-slot")).toHaveCount(0);
});
