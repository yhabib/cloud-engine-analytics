import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const note = (page: import("@playwright/test").Page) => page.locator("[data-visitors-note]");

test("a multi-day range explains that visitors are a sum of daily unique visitors", async ({ page }) => {
  await step(page, "open the last 30 days", async () => {
    await page.goto(`${SITE}&range=30d`);
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toContainText("sum of each day's unique visitors");
    const tile = page.locator('[data-metric="visitors"]');
    await expect(tile).toHaveAttribute("title", /sum of each day's unique visitors/);
    await expect(tile).toHaveAttribute("aria-describedby", "visitors-note");
  });
});

for (const range of ["today", "realtime"]) {
  test(`no visitors note on ${range}`, async ({ page }) => {
    await step(page, `open ${range}`, async () => {
      await page.goto(`${SITE}&range=${range}`);
      await expect(page.locator("#metrics")).toBeVisible();
      await expect(note(page)).toHaveCount(0);
      await expect(page.locator('[data-metric="visitors"]')).not.toHaveAttribute("title", /.+/);
    });
  });
}

test("no visitors note on a one-day custom range", async ({ page }) => {
  await step(page, "open a recent single day", async () => {
    const d = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    await page.goto(`${SITE}&range=custom&from=${d}&to=${d}`);
    await expect(page.locator("#metrics")).toBeVisible();
    await expect(note(page)).toHaveCount(0);
  });
});
