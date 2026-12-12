import type { Locator, Page } from "@playwright/test";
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

async function expectFocusRingInsideTablist(tablist: Locator, tab: Locator) {
  await expect(tab).toBeFocused();
  const [listRect, tabMetrics] = await Promise.all([
    tablist.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }),
    tab.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const width = s.outlineStyle === "none" ? 0 : parseFloat(s.outlineWidth);
      const offset = parseFloat(s.outlineOffset);
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        spread: width + offset,
      };
    }),
  ]);
  expect(tabMetrics.spread).toBeGreaterThan(0);
  expect(tabMetrics.left - tabMetrics.spread).toBeGreaterThanOrEqual(listRect.left - 0.5);
  expect(tabMetrics.right + tabMetrics.spread).toBeLessThanOrEqual(listRect.right + 0.5);
  expect(tabMetrics.top - tabMetrics.spread).toBeGreaterThanOrEqual(listRect.top - 0.5);
  expect(tabMetrics.bottom + tabMetrics.spread).toBeLessThanOrEqual(listRect.bottom + 0.5);
}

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

  await step(page, "keyboard focus rings fit inside the tablist", async () => {
    const referrers = tablist.getByRole("tab", { name: "Referrers", exact: true });
    const source = tablist.getByRole("tab", { name: "Source", exact: true });
    const ref = tablist.getByRole("tab", { name: "Ref", exact: true });
    await referrers.focus();
    await page.keyboard.press("ArrowRight");
    await expectFocusRingInsideTablist(tablist, source);
    await page.keyboard.press("ArrowLeft");
    await expectFocusRingInsideTablist(tablist, referrers);
    await page.keyboard.press("End");
    await expectFocusRingInsideTablist(tablist, ref);
    await page.keyboard.press("Home");
  });

  await step(page, "Ref can be clicked and shows its panel", async () => {
    const ref = tablist.getByRole("tab", { name: "Ref", exact: true });
    await ref.scrollIntoViewIfNeeded();
    await ref.click();
    await expect(ref).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`#${await ref.getAttribute("aria-controls")}`)).toBeVisible();
  });
});

test("the Sources tab focus rings are not clipped on desktop (1280 px)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/site/?id=landing");
  const tablist = page.getByRole("tablist", { name: "Sources" });
  await expect(tablist).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  await step(page, "keyboard focus rings fit inside the tablist", async () => {
    const referrers = tablist.getByRole("tab", { name: "Referrers", exact: true });
    const source = tablist.getByRole("tab", { name: "Source", exact: true });
    const ref = tablist.getByRole("tab", { name: "Ref", exact: true });
    await referrers.focus();
    await page.keyboard.press("ArrowRight");
    await expectFocusRingInsideTablist(tablist, source);
    await page.keyboard.press("ArrowLeft");
    await expectFocusRingInsideTablist(tablist, referrers);
    await page.keyboard.press("End");
    await expectFocusRingInsideTablist(tablist, ref);
  });
});
