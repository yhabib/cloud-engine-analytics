import { expect, test } from "@playwright/test";

const base = "http://127.0.0.1:4175";

test("the landing preview shows traffic from the stub API", async ({ page }) => {
  await page.goto(`${base}/`);

  const preview = page.locator("#preview");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveText(/\S/);
});

test("the landing preview stays hidden when stats fail", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.addInitScript(() => localStorage.setItem("e2e-fail-stats", "1"));
  await page.goto(`${base}/`);

  const preview = page.locator("#preview");
  await expect(preview).toBeHidden();
  await expect(preview).toBeEmpty();
  expect(pageErrors).toEqual([]);
});

const dayRe = "(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]{2} \\d{1,2}";

test("the panel shows seven bars and the week pressed", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".land-panel-bar")).toHaveCount(7);
  await expect(panel.locator('[data-range="7d"]')).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".land-panel-sentence")).toContainText("last 7 days");
});

test("the range and metric switches change the sentence and the bars", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  const sentence = panel.locator(".land-panel-sentence");
  await expect(panel.locator(".land-panel-bar")).toHaveCount(7);

  await panel.getByRole("button", { name: /30 days/ }).click();
  await expect(sentence).toContainText("last 30 days");
  await expect(panel.locator(".land-panel-bar")).toHaveCount(30);
  await expect(panel.locator('[data-range="30d"]')).toBeFocused();

  await panel.getByRole("button", { name: /Page views/ }).click();
  await expect(sentence).toContainText("page views");
  await expect(panel.locator('[data-metric="views"]')).toBeFocused();
  await expect(panel.locator('[data-metric="views"]')).toHaveAttribute("aria-pressed", "true");
});

test("the keys T and W change the range", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  await expect(panel).toBeVisible();
  await page.keyboard.press("t");
  await expect(panel.locator(".land-panel-sentence")).toContainText("last 30 days");
  await expect(panel.locator(".land-panel-bar")).toHaveCount(30);
  await page.keyboard.press("w");
  await expect(panel.locator(".land-panel-sentence")).toContainText("last 7 days");
  await expect(panel.locator(".land-panel-bar")).toHaveCount(7);
});

test("the chart reads a day with the arrow keys and Escape goes back", async ({ page }) => {
  await page.goto(`${base}/`);
  const panel = page.locator("#preview");
  const sentence = panel.locator(".land-panel-sentence");
  await expect(panel).toBeVisible();
  const before = await sentence.innerText();
  await panel.locator(".land-panel-chart").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(sentence).toHaveText(new RegExp(`^This page had .+ on ${dayRe}\\.$`));
  await page.keyboard.press("Escape");
  await expect(sentence).toHaveText(before);
});

test("the page has no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${base}/`);
  await expect(page.locator("#preview")).toBeVisible();
  await page
    .locator("#preview")
    .getByRole("button", { name: /30 days/ })
    .click();
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
});
