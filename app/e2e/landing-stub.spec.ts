import { expect, test } from "@playwright/test";

const base = "http://127.0.0.1:4175";

test("the landing preview shows traffic from the stub API", async ({ page }) => {
  await page.goto(`${base}/`);

  const preview = page.locator("#preview");
  await expect(preview).toBeVisible();
  await expect(preview.locator('[data-metric="visitors"] strong')).toHaveText(/^[\d,]+$/);
  await expect(preview.locator(".land-panel-line").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the live dashboard" })).toBeVisible();
});

test("the panel keeps its frame and says so when stats fail", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.addInitScript(() => localStorage.setItem("e2e-fail-stats", "1"));
  await page.goto(`${base}/`);

  const preview = page.locator("#preview");
  await expect(preview.locator(".land-panel-live")).toHaveText("The numbers of this page are not available now.");
  await expect(preview.locator(".land-panel-tile")).toHaveCount(5);
  await expect(preview.locator('[data-metric="visitors"] strong')).toHaveText("–");
  await expect(preview.locator(".land-panel-line")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("the numbers do not move the page when they arrive", async ({ page }) => {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) shifts.push(entry.value);
      }
    }).observe({ type: "layout-shift", buffered: true });
    (window as unknown as { shifts: number[] }).shifts = shifts;
  });
  const preview = page.locator("#preview");
  const size = async () => {
    const box = await preview.boundingBox();
    return { width: box?.width, height: box?.height };
  };

  // The frame that the page holds before the numbers arrive.
  await page.goto(`${base}/`);
  await page.evaluate(() => localStorage.setItem("e2e-hold-stats", "1"));
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(preview.locator('[data-metric="visitors"] strong')).toHaveText("–");
  const frame = await size();

  await page.evaluate(() => localStorage.removeItem("e2e-hold-stats"));
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(preview.locator(".land-panel-line").first()).toBeVisible();
  expect(await size()).toEqual(frame);
  const shift = await page.evaluate(() =>
    (window as unknown as { shifts: number[] }).shifts.reduce((a, b) => a + b, 0),
  );
  expect(shift).toBeLessThan(0.01);

  await preview.getByRole("button", { name: /30 days/ }).click();
  await preview.getByRole("button", { name: /Bounce rate/ }).click();
  await expect(preview.locator('[data-metric="bounce-rate"]')).toHaveAttribute("aria-pressed", "true");
  expect(await size()).toEqual(frame);
});

const dayRe = "(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]{2} \\d{1,2}";

test("the panel shows 30 days pressed, with the axis of 30 days", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  await expect(panel.locator(".land-panel-line").first()).toBeVisible();
  await expect(panel.locator('[data-range="30d"]')).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".land-panel-axis-label")).toHaveCount(5);
  await expect(panel.locator(".land-panel-axis-label--end")).toHaveText("Today");
  await expect(panel.locator(".land-panel-line--partial")).toHaveCount(1);
});

test("the range and metric switches change the tiles and the chart", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  const visitors = panel.locator('[data-metric="visitors"] strong');
  await expect(panel.locator(".land-panel-line").first()).toBeVisible();
  const month = await visitors.innerText();

  await panel.getByRole("button", { name: /7 days/ }).click();
  await expect(panel.locator('[data-range="7d"]')).toBeFocused();
  await expect(panel.locator('[data-range="7d"]')).toHaveAttribute("aria-pressed", "true");
  await expect(visitors).not.toHaveText(month);
  await expect(panel.locator(".land-panel-axis-label")).toHaveCount(7);

  await panel.getByRole("button", { name: /Page views/ }).click();
  await expect(panel.locator('[data-metric="views"]')).toBeFocused();
  await expect(panel.locator('[data-metric="views"]')).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".land-panel-chart")).toHaveAttribute("aria-label", /^Page views of this page/);
});

test("the chart reads a day with the arrow keys and Escape goes back", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  await expect(panel.locator(".land-panel-line").first()).toBeVisible();
  await panel.locator(".land-panel-chart").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(panel.locator(".land-panel-tip-date")).toHaveText(new RegExp(`^${dayRe}$`));
  await expect(panel.locator(".land-panel-tip")).toContainText("Today so far");
  await expect(panel.locator(".land-panel-say")).toHaveText(new RegExp(`^${dayRe}: [\\d,]+ visitors?\\.$`));
  await page.keyboard.press("ArrowLeft");
  await expect(panel.locator(".land-panel-tip")).not.toContainText("Today so far");
  await page.keyboard.press("Escape");
  await expect(panel.locator(".land-panel-tip")).toHaveCount(0);
  await expect(panel.locator(".land-panel-say")).toBeEmpty();
});

test("the pointer shows the value of the day under it", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  await expect(panel.locator(".land-panel-line").first()).toBeVisible();
  await panel.locator(".land-panel-plot").scrollIntoViewIfNeeded();
  const box = await panel.locator(".land-panel-plot").boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height / 2);
  await expect(panel.locator(".land-panel-tip-date")).toHaveText(new RegExp(`^${dayRe}$`));
  await expect(panel.locator(".land-panel-tip-val")).toHaveText(/^[\d,]+ visitors?$/);
  await expect(panel.locator(".land-panel-guide")).toHaveCount(1);
  await page.mouse.move(box!.x + box!.width * 0.5, box!.y - 200);
  await expect(panel.locator(".land-panel-tip")).toHaveCount(0);
});

test("the page has no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${base}/`);
  await expect(page.locator("#preview .land-panel-line").first()).toBeVisible();
  await page
    .locator("#preview")
    .getByRole("button", { name: /30 days/ })
    .click();
  // The tip of the last day opens to the left, and the tip of the first day to the right.
  await page.locator("#preview .land-panel-chart").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#preview .land-panel-tip")).toBeVisible();
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
});
