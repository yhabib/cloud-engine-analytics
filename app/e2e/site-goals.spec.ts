import { readFile } from "node:fs/promises";
import { expect, step, test } from "./helpers.ts";

type Page = import("@playwright/test").Page;
const goalsTab = (page: Page) => page.getByRole("tab", { name: "Goals", exact: true });
const goalsPanel = (page: Page) => page.locator("#ledger-panel-goals");
// A site with events and no goals opens on Events, so select Goals.
const openGoals = async (page: Page) => {
  await goalsTab(page).click();
  return goalsPanel(page);
};

test("site goals: add a goal in settings, see it on the site page, and filter by it", async ({ page }) => {
  await step(page, "add Signup goal in settings", async () => {
    await page.goto("/settings/");
    const goals = page.locator("#goals-section");
    await goals.getByRole("button", { name: "Add a goal", exact: true }).click();
    await goals.getByLabel("Name", { exact: true }).fill("Signup");
    await goals.getByLabel("Kind", { exact: true }).selectOption("event");
    await goals.getByLabel("Event name", { exact: true }).fill("signup");
    await goals.getByRole("button", { name: "Add", exact: true }).click();
    await expect(goals.getByRole("cell", { name: "Signup", exact: true })).toBeVisible();
  });

  await step(page, "open site page and see Signup with visitors, conversions and rate", async () => {
    await page.goto("/site/?id=landing&range=30d");
    // The panel opens on Goals, the first tab with data.
    await expect(goalsTab(page)).toHaveAttribute("aria-selected", "true");
    const panel = goalsPanel(page);
    const row = panel.getByRole("listitem").first();
    await expect(row).toContainText("Signup");
    await expect(row).toContainText("5 conversions");
    await expect(row.locator(".ledger-value")).toHaveText("3");
    await expect(row.locator(".ledger-share").first()).toHaveText(/^\d+\.\d%$/);
    const head = panel.locator(".ledger-colhead");
    await expect(head).toHaveText("GoalVisitorsRateRevenue");
  });

  await step(page, "click Signup to filter by goal", async () => {
    await goalsPanel(page).getByRole("button", { name: "Signup", exact: true }).click();
    const bar = page.getByRole("region", { name: "Filters" });
    await expect(bar).toContainText("Goal");
    await expect(bar).toContainText("Signup");
    await expect(page).toHaveURL(/f\.goal=Signup/);
  });
});

test("site goals: owner with no goals sees empty state and link to settings", async ({ page }) => {
  await page.goto("/site/?id=shop&range=30d");
  const panel = await openGoals(page);
  await expect(panel).toContainText("No goals yet.");
  const link = panel.getByRole("link", { name: "Add a goal" });
  await expect(link).toHaveAttribute("href", "/settings/#goals-shop");

  await link.click();
  await expect(page).toHaveURL(/\/settings\/#goals-shop$/);
  await expect(page.locator("#goals-site")).toHaveValue("shop");
});

test("site goals: viewer with no goals has no Goals tab", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("e2e-viewer", "landing");
  });
  await page.goto("/site/?id=landing&range=30d");
  await expect(page.getByRole("tab", { name: "Events", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Goals", exact: true })).toHaveCount(0);
});

test("site goals: Realtime hides the Goals tab", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "e2e-goals",
      JSON.stringify({
        landing: [{ name: "Signup", kind: { event: "signup" }, currency: null }],
      }),
    );
  });
  await page.goto("/site/?id=landing&range=realtime");
  await expect(page.locator(".metric-window")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Events", exact: true })).toBeVisible();
  await expect(goalsTab(page)).toHaveCount(0);
});

test("site goals: Details dialog lists goals and downloads CSV", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "e2e-goals",
      JSON.stringify({
        landing: [
          { name: "Signup", kind: { event: "signup" }, currency: null },
          { name: "Docs", kind: { path: "/docs/*" }, currency: null },
        ],
      }),
    );
  });
  await page.goto("/site/?id=landing&range=30d");
  const panel = goalsPanel(page);
  await panel.getByRole("button", { name: "Details", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Goals" });
  const rows = dialog.locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Signup");
  await expect(rows.nth(1)).toContainText("Docs");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^landing-goals-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(await readFile(await download.path(), "utf8")).toBe(
    "\uFEFFGoal,Visitors,Conversions\r\nSignup,3,5\r\nDocs,2,4\r\n",
  );
});
