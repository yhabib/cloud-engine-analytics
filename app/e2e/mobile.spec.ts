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
    ready: (p: Page) => p.getByRole("heading", { name: "Sources", exact: true }),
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

test("the Sources tabs are one menu button at 360 px", async ({ page }) => {
  await page.setViewportSize(VIEWPORTS[0]);
  await page.goto("/site/?id=landing");
  const sources = page.locator(".ledger-section--sources");
  await expect(sources.getByRole("tablist")).toBeHidden();
  const button = sources.getByRole("button", { name: "Channels", exact: true });
  await expect(button).toBeVisible();

  await step(page, "the menu holds each tab", async () => {
    await button.click();
    const menu = page.getByRole("menu", { name: "Sources" });
    await expect(menu.getByRole("menuitemradio")).toHaveText([
      "Channels",
      "Referrers",
      "Source",
      "Medium",
      "Campaign",
      "Ref",
    ]);
    await expect(menu.getByRole("menuitemradio", { name: "Channels" })).toHaveAttribute("aria-checked", "true");
  });

  await step(page, "Ref can be picked and shows its panel", async () => {
    await page.getByRole("menuitemradio", { name: "Ref", exact: true }).click();
    await expect(sources.getByRole("button", { name: "Ref", exact: true })).toBeVisible();
    await expect(page.locator("#ledger-panel-refs")).toBeVisible();
    await expect(page.locator("#ledger-panel-channels")).toBeHidden();
  });
});

test("a scrub does not move the chart", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/site/?id=landing&range=30d");
  const plot = page.locator("#plot").getByRole("img");
  await plot.scrollIntoViewIfNeeded();
  const before = await plot.boundingBox();
  if (!before) throw new Error("Chart has no bounds");
  const scroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(before.x + before.width / 3, before.y + before.height / 2);
  await expect(page.locator("#plot .plot-tip-date")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  const after = await plot.boundingBox();
  expect(after!.y).toBeCloseTo(before.y, 0);
});

test.describe("a phone, whose scrollbar takes no width", () => {
  test.use({ isMobile: true, hasTouch: true });

  test("the compare button holds its whole text on each phone width", async ({ page }) => {
    for (const query of ["range=yesterday", "range=12m", "range=30d", "range=12m&compare=year"]) {
      await page.goto(`/site/?id=landing&${query}`);
      for (let width = 320; width <= 420; width += 10) {
        await page.setViewportSize({ width, height: 800 });
        const button = page.locator(".cmp-btn");
        await expect(button).toBeVisible();
        const [cut, room] = await button.evaluate((el) => {
          const text = el.querySelector(".cmp-btn-short")!;
          return [
            text.scrollWidth - text.clientWidth,
            el.getBoundingClientRect().right - text.getBoundingClientRect().right,
          ];
        });
        expect(cut, `${query} at ${width} px`).toBeLessThanOrEqual(0);
        expect(room, `${query} at ${width} px`).toBeGreaterThanOrEqual(4);
      }
    }
  });
});
