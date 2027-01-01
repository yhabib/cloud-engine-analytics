import { expect, expect404, step, test } from "./helpers.ts";

test("dashboard smoke", async ({ page }) => {
  await step(page, "open the sites grid", async () => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "landing" })).toBeVisible();
  });

  await step(page, "open the landing site", async () => {
    await page.getByRole("link", { name: "landing" }).click();
    await expect(page).toHaveURL(/\/site\/\?.*id=landing/);
    await expect(page.getByRole("group", { name: "Period" }).getByRole("button", { name: "30 days" })).toBeVisible();
  });

  await step(page, "change the range to the last 7 days", async () => {
    await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "7 days" }).click();
    await expect(page).toHaveURL(/range=7d/);
  });

  const panels: Record<string, string[]> = {
    Sources: ["Channels", "Referrers", "Source", "Medium", "Campaign", "Ref"],
    Pages: ["Top pages", "Entry pages", "Exit pages", "Bounce rate"],
    Countries: ["Countries", "Languages"],
  };
  for (const [panel, tabs] of Object.entries(panels)) {
    for (const name of tabs) {
      await step(page, `select the ${panel} tab "${name}"`, async () => {
        const tab = page.getByRole("tab", { name, exact: true });
        await tab.click();
        await expect(tab).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
        for (const other of tabs.filter((tabName) => tabName !== name)) {
          await expect(page.getByRole("tabpanel", { name: other, exact: true, includeHidden: true })).toBeHidden();
        }
      });
    }
  }

  await step(page, "toggle the theme", async () => {
    const html = page.locator("html");
    const before = await html.getAttribute("data-theme");
    await page.getByRole("button", { name: /^Theme: / }).click();
    await expect(html).not.toHaveAttribute("data-theme", before ?? "");
  });

  await step(page, "open the settings from the nav", async () => {
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\//);
    await expect(page.getByRole("heading", { name: "Settings", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Account:/ })).toBeVisible();
  });
});

test("first load shows the frame instead of Loading text", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-hold-stats", "1"));
  await page.goto("/site/?id=landing");
  await expect(page.locator(".metric-tile")).toHaveCount(6);
  await expect(page.locator(".plot-grid")).toHaveCount(3);
  await expect(page.locator(".ledger-rows--frame")).toHaveCount(5);
  // The heads are real: the titles, the tabs and the column heads.
  await expect(page.locator(".ledger-section--devices .ledger-tab")).toHaveText(["Browsers", "Systems", "Screens"]);
  await expect(page.locator(".ledger-section--devices .ledger-colhead span").first()).toHaveText("Browser");
  await expect(page.getByText("Loading…")).toHaveCount(0);
});

test("a missing path shows the 404 page", async ({ page, baseURL }) => {
  const url = new URL("/no/such/page", baseURL).href;
  expect404(page, url);
  const response = await page.goto(url);
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("main").getByRole("paragraph").filter({ hasText: "This page does not exist." }),
  ).toBeVisible();
  // The page is not one of the items of the menu.
  await expect(page.locator(".dash-nav [aria-current]")).toHaveCount(0);
});
