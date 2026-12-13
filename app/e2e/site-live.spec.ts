import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const VIEWPORTS = [
  { name: "1280x800", width: 1280, height: 800 },
  { name: "390x844", width: 390, height: 844 },
];
const RANGES = [
  { id: "today", name: "Today" },
  { id: "7d", name: "Last 7 days" },
  { id: "30d", name: "Last 30 days" },
];

for (const viewport of VIEWPORTS) {
  test(`site live: sits in the control bar below the sentence at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    for (const range of RANGES) {
      await step(page, `${range.name} (${range.id})`, async () => {
        await page.goto(`${SITE}&range=${range.id}`);
        const live = page.locator("#live");
        await expect(page.locator("#say")).toHaveText(/^landing\s+had\s+/, { useInnerText: true });
        await expect(live).toBeVisible();
        await expect(page.locator(".bar #live")).toHaveCount(1);
        await expect(page.locator(".dash-say #live")).toHaveCount(0);
        await expect(live).toContainText(/current visitors?$/);

        const sayBox = await page.locator("#say").boundingBox();
        const liveBox = await live.boundingBox();
        expect(sayBox).not.toBeNull();
        expect(liveBox).not.toBeNull();
        if (sayBox && liveBox) expect(liveBox.y).toBeGreaterThanOrEqual(sayBox.y + sayBox.height);
      });
    }
  });
}

test("site live: the count opens Realtime", async ({ page }) => {
  await page.goto(SITE);
  await page.locator(".bar #live").click();
  await expect(page).toHaveURL(/range=realtime/);
  await expect(page.getByRole("group", { name: "Period" }).getByRole("button", { name: "Realtime" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("site live: the bar sticks to the top after a scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto(`${SITE}&range=30d`);
  const bar = page.locator(".bar");
  await expect(bar).toBeVisible();
  await expect(bar).not.toHaveClass(/is-stuck/);
  await page.mouse.wheel(0, 700);
  await expect(bar).toHaveClass(/is-stuck/);
  await expect.poll(async () => (await bar.boundingBox())?.y ?? Number.NaN).toBeLessThanOrEqual(1);
  await expect(page.locator(".bar #live")).toBeVisible();
  await page.mouse.wheel(0, -2000);
  await expect(bar).not.toHaveClass(/is-stuck/);
});
