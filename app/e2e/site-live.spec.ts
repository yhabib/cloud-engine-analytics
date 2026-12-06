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
  test(`site live: sits below the headline and above the insight at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    for (const range of RANGES) {
      await step(page, `${range.name} (${range.id})`, async () => {
        await page.goto(`${SITE}&range=${range.id}`);

        const say = page.locator("#say");
        const live = page.locator("#live");
        const change = page.locator("#change");
        const container = page.locator(".dash-say");

        await expect(say).toHaveText(/^landing\s+had\s+/, { useInnerText: true });
        await expect(live).toBeVisible();

        const sayBox = await say.boundingBox();
        const liveBox = await live.boundingBox();
        const containerBox = await container.boundingBox();

        expect(sayBox, "#say has a bounding box").not.toBeNull();
        expect(liveBox, "#live has a bounding box").not.toBeNull();
        expect(containerBox, ".dash-say has a bounding box").not.toBeNull();
        if (!sayBox || !liveBox || !containerBox) return;

        expect(liveBox.y).toBeGreaterThanOrEqual(sayBox.y + sayBox.height);
        expect(Math.abs(liveBox.x - sayBox.x)).toBeLessThanOrEqual(1);
        expect(liveBox.width).toBeLessThan(containerBox.width);

        if (await change.isVisible()) {
          const changeBox = await change.boundingBox();
          expect(changeBox, "#change has a bounding box").not.toBeNull();
          if (changeBox) {
            expect(liveBox.y + liveBox.height).toBeLessThanOrEqual(changeBox.y);
          }
        }
      });
    }
  });
}
