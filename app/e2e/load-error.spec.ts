import { expect, step, test } from "./helpers.ts";

test("the sites page with no backend shows one sentence, and the technical text only in Details", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) localStorage.setItem("e2e-fail-overview", "1");
    sessionStorage.setItem("seeded", "1");
  });
  await page.goto("/");
  const block = page.locator("main").getByRole("alert");
  await expect(block).toContainText("The sites did not load.");
  const technical = block.getByText("Failed to fetch HTTP request");
  await expect(technical).toBeHidden();
  await step(page, "open Details", async () => {
    await block.getByText("Details").click();
    await expect(technical).toBeVisible();
  });
  await step(page, "Retry loads the sites", async () => {
    await page.evaluate(() => localStorage.removeItem("e2e-fail-overview"));
    await block.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator("[data-site-card]").first()).toBeVisible();
  });
});

for (const path of ["/", "/site/?id=landing", "/settings/", "/404.html"]) {
  test(`each button and field of ${path} has the font of the app`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeAttached();
    await expect(page.getByRole("button").first()).toBeVisible();
    const fonts = await page.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll("button, input, select, textarea")].map((el) => getComputedStyle(el).fontFamily),
      ),
    ]);
    expect(fonts.filter((font) => !/^"?(Inter|ui-monospace|SFMono|Menlo)/.test(font))).toEqual([]);
  });
}
