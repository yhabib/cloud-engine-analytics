import { expect, test } from "./helpers.ts";

test("the Engine block shows three meters with their meaning lines", async ({ page }) => {
  await page.goto("/");
  const engine = page.locator("[data-canister-status]");
  await expect(engine.getByRole("heading", { name: "Engine" })).toBeVisible();
  const meters = engine.locator("[data-engine-meter]");
  await expect(meters).toHaveCount(3);
  // The fixture has a 3 GiB memory limit and 4 MiB used.
  await expect(meters.nth(0)).toContainText("5.00 T cycles");
  await expect(meters.nth(0)).toContainText("50% of a 10 T top-up.");
  await expect(meters.nth(1)).toContainText("4.0 MiB");
  await expect(meters.nth(1)).toContainText("Under 1% of 3.0 GiB.");
  await expect(meters.nth(2)).toContainText("1.0 MiB");
  await expect(meters.nth(2)).toContainText("Under 1% of 500 GiB.");
  await expect(meters.nth(0).locator("i")).toHaveAttribute("style", /width:\s*50%/);
});

test("0 cycles show a full fill and nothing to top up", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-zero-cycles", "1"));
  await page.goto("/");
  const meter = page.locator("[data-engine-meter]").first();
  await expect(meter).toContainText("Included in your engine");
  await expect(meter).toContainText("Nothing to top up.");
  await expect(meter.locator("i")).toHaveAttribute("style", /width:\s*100%/);
});

test("the Engine block has no horizontal overflow at 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await expect(page.locator("[data-engine-meter]")).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
