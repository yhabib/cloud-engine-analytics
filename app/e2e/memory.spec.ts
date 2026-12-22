import { expect, test } from "./helpers.ts";

const PAGES = ["/", "/site/?id=landing", "/settings/"];

test.describe("normal state", () => {
  for (const path of PAGES) {
    test(`no memory warning on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await expect(page.locator("[data-memory-warning]")).toHaveCount(0);
    });
  }

  test("the settings Canister section shows memory, version and a cycle balance", async ({ page }) => {
    await page.goto("/settings/");
    const section = page.locator("[data-canister-section]");
    await expect(section).toContainText("Memory reserved4.0 MiB");
    await expect(section).toContainText("3.0 GiB");
    await expect(section).toContainText("0.1.0");
    await expect(section).toContainText("5.00 T cycles");
  });

  test("0 cycles, as on an engine: the Canister section shows no cycles", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("e2e-zero-cycles", "1"));
    await page.goto("/settings/");
    const section = page.locator("[data-canister-section]");
    await expect(section).toContainText("4.0 MiB");
    await expect(section).not.toContainText(/cycles/i);
  });
});

test.describe("low memory", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("e2e-low-memory", "1"));
  });

  for (const path of PAGES) {
    test(`banner on ${path}`, async ({ page }) => {
      await page.goto(path);
      const banner = page.locator("[data-memory-warning]");
      await expect(banner).toContainText("2.7 GiB");
      await expect(banner.getByRole("link", { name: "What to do" })).toHaveAttribute("href", /#memory$/);
    });
  }

  test("the settings section shows the warning", async ({ page }) => {
    await page.goto("/settings/");
    const section = page.locator("[data-canister-section]");
    await expect(section).toContainText("low on memory");
    await expect(section.getByRole("link", { name: "What to do" })).toHaveAttribute("href", /#memory$/);
  });
});

test("a viewer sees no banner and no Canister section", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("e2e-low-memory", "1");
    localStorage.setItem("e2e-viewer", "landing");
  });
  await page.goto("/settings/");
  await expect(page.locator("#gate")).not.toBeEmpty();
  await expect(page.locator("[data-memory-warning]")).toHaveCount(0);
  await expect(page.locator("[data-canister-section]")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator("[data-memory-warning]")).toHaveCount(0);
});
