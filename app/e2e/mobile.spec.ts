import { expect, step, test } from "./helpers.ts";

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 412, height: 915 },
];

// Each page, and what shows that its main content is there.
const PAGES = [
  {
    path: "/",
    ready: (p: import("@playwright/test").Page) => p.getByRole("link", { name: /landing/ }).first(),
  },
  {
    path: "/sites/",
    ready: (p: import("@playwright/test").Page) => p.getByRole("link", { name: /landing/ }).first(),
  },
  {
    path: "/site/?id=landing",
    ready: (p: import("@playwright/test").Page) => p.getByRole("tablist", { name: "Sources" }),
  },
  {
    path: "/settings/",
    ready: (p: import("@playwright/test").Page) => p.getByRole("heading", { name: "Settings", exact: true, level: 1 }),
  },
];

for (const viewport of VIEWPORTS) {
  for (const { path, ready } of PAGES) {
    test(`${path} fits a ${viewport.width} px phone`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await step(page, "load the page", async () => {
        await page.goto(path);
        await expect(ready(page)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
      });
      await step(page, "the page does not scroll sideways", async () => {
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width).toBeLessThanOrEqual(viewport.width);
      });
    });
  }
}

test("the Sources tabs stay on one line and scroll inside their row at 360 px", async ({ page }) => {
  await page.setViewportSize(VIEWPORTS[0]);
  await page.goto("/site/?id=landing");
  const tablist = page.getByRole("tablist", { name: "Sources" });
  await expect(tablist).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  await step(page, "all tabs share one line", async () => {
    const tops = await tablist.getByRole("tab").evaluateAll((tabs) => tabs.map((t) => t.getBoundingClientRect().top));
    expect(tops).toHaveLength(5);
    expect(new Set(tops).size).toBe(1);
  });

  await step(page, "the row fits the screen and shows no scrollbar", async () => {
    const box = await tablist.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    const bar = await tablist.evaluate((el) => (el as HTMLElement).offsetHeight - el.clientHeight);
    expect(bar).toBe(0);
  });

  await step(page, "Ref can be clicked and shows its panel", async () => {
    const ref = tablist.getByRole("tab", { name: "Ref", exact: true });
    await ref.scrollIntoViewIfNeeded();
    await ref.click();
    await expect(ref).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`#${await ref.getAttribute("aria-controls")}`)).toBeVisible();
  });
});
