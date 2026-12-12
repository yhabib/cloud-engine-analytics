import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 412, height: 915 },
];

// Each page, and what shows that its main content is there.
const PAGES = [
  {
    path: "/",
    ready: (p: Page) => p.getByRole("link", { name: /landing/ }).first(),
  },
  {
    path: "/sites/",
    ready: (p: Page) => p.getByRole("link", { name: /landing/ }).first(),
  },
  {
    path: "/site/?id=landing",
    ready: (p: Page) => p.getByRole("tablist", { name: "Sources" }),
  },
  {
    path: "/settings/",
    ready: (p: Page) => p.getByRole("heading", { name: "Settings", exact: true, level: 1 }),
  },
];

for (const viewport of VIEWPORTS) {
  for (const { path, ready } of PAGES) {
    test(`${path} fits a ${viewport.width} px phone`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const sites = path === "/" || path === "/sites/";
      if (sites) await page.addInitScript(() => localStorage.setItem("e2e-ledger-sites", "1"));
      await step(page, "load the page", async () => {
        await page.goto(path);
        await expect(ready(page)).toBeVisible();
        if (sites) {
          await expect(page.locator(".s-head")).toBeHidden();
          await expect(page.locator('[data-site-card="retired"] .s-spark')).toBeHidden();
          await expect(page.locator('[data-site-card="landing"] .s-meta')).toContainText("237 page views");
          await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
        }
        await page.evaluate(() => document.fonts.ready);
      });
      await step(page, "the page does not scroll sideways", async () => {
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width).toBeLessThanOrEqual(viewport.width);
      });
    });
  }
}

test("the Sources tabs wrap and nothing is clipped at 360 px", async ({ page }) => {
  await page.setViewportSize(VIEWPORTS[0]);
  await page.goto("/site/?id=landing");
  const tablist = page.getByRole("tablist", { name: "Sources" });
  await expect(tablist).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  await step(page, "every tab is inside the screen", async () => {
    const tabs = tablist.getByRole("tab");
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) {
      const box = await tab.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    }
  });

  await step(page, "Ref can be clicked and shows its panel", async () => {
    const ref = tablist.getByRole("tab", { name: "Ref", exact: true });
    await ref.click();
    await expect(ref).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`#${await ref.getAttribute("aria-controls")}`)).toBeVisible();
  });
});
