import { expect, step, test } from "./helpers.ts";

type Page = import("@playwright/test").Page;
const funnelsTab = (page: Page) => page.getByRole("tab", { name: "Funnels", exact: true });
const region = (page: Page) => page.locator("#ledger-panel-funnels");
const TOO_LARGE = "This range holds too many hits for a filter. Select a shorter range.";

const seed = (page: import("@playwright/test").Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem("e2e-funnels")) return;
    localStorage.setItem(
      "e2e-funnels",
      JSON.stringify({
        landing: [
          { name: "Checkout", steps: [{ event: "add_to_cart" }, { path: "/checkout/*" }, { event: "purchase" }] },
          { name: "Docs", steps: [{ path: "/docs/*" }, { event: "signup" }] },
        ],
      }),
    );
  });

test("site funnels: add funnels in settings, select one and read the steps", async ({ page }) => {
  await step(page, "add Checkout and Docs in settings", async () => {
    await page.goto("/settings/");
    const section = page.locator("#funnels-section");
    await section.locator("#funnels-site").selectOption("landing");
    await section.getByRole("button", { name: "Add a funnel", exact: true }).click();
    await section.locator("#funnel-name").fill("Checkout");
    await section.getByLabel("Step 1 event name").fill("add_to_cart");
    await section.getByLabel("Step 2 kind").selectOption("path");
    await section.getByLabel("Step 2 path").fill("/checkout/*");
    await section.getByRole("button", { name: "Add step" }).click();
    await section.getByLabel("Step 3 event name").fill("purchase");
    await section.getByRole("button", { name: "Add funnel" }).click();
    await expect(section.getByRole("cell", { name: "Checkout", exact: true })).toBeVisible();
    await section.getByRole("button", { name: "Add a funnel", exact: true }).click();
    await section.locator("#funnel-name").fill("Docs");
    await section.getByLabel("Step 1 event name").fill("a");
    await section.getByLabel("Step 2 event name").fill("b");
    await section.getByRole("button", { name: "Add funnel" }).click();
    await expect(section.getByRole("cell", { name: "Docs", exact: true })).toBeVisible();
  });

  await step(page, "select Checkout and read the numbers", async () => {
    await page.goto("/site/?id=landing&range=30d");
    await funnelsTab(page).click();
    const panel = region(page);
    await panel.getByLabel("Funnel", { exact: true }).selectOption("Docs");
    await expect(page).toHaveURL(/funnel=Docs$/);
    await panel.getByLabel("Funnel", { exact: true }).selectOption("Checkout");
    await expect(page).toHaveURL(/funnel=Checkout$/);
    const rows = panel.getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("10 visitors");
    await expect(rows.nth(0)).toContainText("100.0% of step 1");
    await expect(rows.nth(1)).toContainText("7 visitors");
    await expect(rows.nth(1)).toContainText("70.0% of step 1");
    await expect(rows.nth(1)).toContainText("70.0%");
    await expect(rows.nth(0)).toContainText("3 left here, 30.0%");
    await expect(rows.nth(1)).toContainText("3 left here, 42.9%");
    await expect(rows.nth(2)).toContainText("4 visitors");
    await expect(rows.nth(2)).toContainText("40.0% of step 1");
    await expect(rows.nth(2)).toContainText("40.0% of the visitors finish the flow");
    await expect(panel).toContainText("does not cross midnight");
  });

  await step(page, "reload keeps Checkout", async () => {
    await page.reload();
    // The address holds the funnel, so the panel opens on Funnels.
    await expect(funnelsTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(region(page).getByLabel("Funnel", { exact: true })).toHaveValue("Checkout");
    await expect(region(page)).toContainText("40.0% of the visitors finish the flow");
  });
});

test("site funnels: owner with no funnels sees the empty state and link", async ({ page }) => {
  await page.goto("/site/?id=shop&range=30d");
  await funnelsTab(page).click();
  const panel = region(page);
  await expect(panel).toContainText("No funnels yet.");
  const link = panel.getByRole("link", { name: "Add a funnel" });
  await expect(link).toHaveAttribute("href", "/settings/#funnels-shop");
  await link.click();
  await expect(page).toHaveURL(/\/settings\/#funnels-shop$/);
  await expect(page.locator("#funnels-site")).toHaveValue("shop");
});

test("site funnels: viewer with no funnels sees only the text", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-viewer", "landing"));
  await page.goto("/site/?id=landing&range=30d");
  await funnelsTab(page).click();
  const panel = region(page);
  await expect(panel).toContainText("This site has no funnels yet.");
  await expect(panel.getByRole("link")).toHaveCount(0);
});

test("site funnels: Realtime hides the Funnels tab", async ({ page }) => {
  await seed(page);
  await page.goto("/site/?id=landing&range=realtime");
  await expect(page.locator(".ledger-window")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Events", exact: true })).toBeVisible();
  await expect(funnelsTab(page)).toHaveCount(0);
});

test("site funnels: range too large shows the filter message", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => localStorage.setItem("e2e-fail-funnel", "range too large for a filter"));
  await page.goto("/site/?id=landing&range=30d");
  await funnelsTab(page).click();
  await expect(region(page).getByRole("alert")).toHaveText(TOO_LARGE);
});
