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
