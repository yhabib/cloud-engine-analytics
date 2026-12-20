import { expect, test } from "./helpers.ts";

for (const url of ["/", "/site/?id=landing", "/settings/"]) {
  test(`${url}: the first Tab stop is the skip link, and it leads to the content`, async ({ page }) => {
    await page.goto(url);
    await expect(page.locator(".dash-top")).toBeVisible();
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#content")).toBeFocused();
  });
}

test("the sites page has the title Sites, and the chart group has a name", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Sites");
  await page.goto("/site/?id=landing");
  await expect(page.locator("#plot")).toHaveAccessibleName(
    /^Visitors for each day\. Use the arrow keys to read a day\.$/,
  );
});

test("with reduced motion no animation runs", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/site/?id=landing");
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  const running = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a instanceof CSSAnimation)
      .map(
        (a) => `${(a as CSSAnimation).animationName} on ${((a.effect as KeyframeEffect).target as Element)?.className}`,
      ),
  );
  expect(running).toEqual([]);
});
