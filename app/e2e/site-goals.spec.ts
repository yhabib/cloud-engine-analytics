import { readFile } from "node:fs/promises";
import { expect, step, test } from "./helpers.ts";

const goalsRegion = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Goals" });

test("site goals: add a goal in settings, see it on the site page, and filter by it", async ({ page }) => {
  await step(page, "add Signup goal in settings", async () => {
    await page.goto("/settings/");
    const goals = page.locator("#goals-section");
    await goals.getByLabel("Name", { exact: true }).fill("Signup");
    await goals.getByLabel("Kind", { exact: true }).selectOption("event");
    await goals.getByLabel("Event name", { exact: true }).fill("signup");
    await goals.getByRole("button", { name: "Add", exact: true }).click();
    await expect(goals.getByRole("cell", { name: "Signup", exact: true })).toBeVisible();
  });

  await step(page, "open site page and see Signup with visitors, conversions and rate", async () => {
    await page.goto("/site/?id=landing&range=30d");
    const panel = goalsRegion(page);
    await expect(panel.getByRole("heading", { name: "Goals", exact: true })).toBeVisible();
    const row = panel.getByRole("listitem").first();
    await expect(row).toContainText("Signup");
    await expect(row).toContainText("5 conversions");
    await expect(row.locator(".ledger-value")).toHaveText("3");
    await expect(row.locator(".ledger-share").first()).toHaveText(/^\d+\.\d%$/);
    const head = panel.locator(".ledger-colhead");
    await expect(head).toHaveText("GoalVisitorsRateRevenue");
  });

  await step(page, "click Signup to filter by goal", async () => {
    await goalsRegion(page).getByRole("button", { name: "Signup", exact: true }).click();
    const bar = page.getByRole("region", { name: "Filters" });
    await expect(bar).toContainText("Goal");
    await expect(bar).toContainText("Signup");
    await expect(page).toHaveURL(/f\.goal=Signup/);
  });
});

test("site goals: owner with no goals sees empty state and link to settings", async ({ page }) => {
  await page.goto("/site/?id=shop&range=30d");
  const panel = goalsRegion(page);
  await expect(panel).toContainText("No goals yet.");
  const link = panel.getByRole("link", { name: "Add a goal" });
  await expect(link).toHaveAttribute("href", "/settings/#goals-shop");

  await link.click();
  await expect(page).toHaveURL(/\/settings\/#goals-shop$/);
  await expect(page.locator("#goals-site")).toHaveValue("shop");
});

test("site goals: viewer with no goals sees only the empty text", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("e2e-viewer", "landing");
  });
  await page.goto("/site/?id=landing&range=30d");
  const panel = goalsRegion(page);
  await expect(panel).toContainText("This site has no goals yet.");
  await expect(panel.getByRole("link")).toHaveCount(0);
});

test("site goals: Realtime hides the Goals panel", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "e2e-goals",
      JSON.stringify({
        landing: [{ name: "Signup", kind: { event: "signup" }, currency: null }],
      }),
    );
  });
  await page.goto("/site/?id=landing&range=realtime");
  await expect(page.locator(".ledger-window")).toBeVisible();
  await expect(goalsRegion(page)).toHaveCount(0);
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
  const panel = goalsRegion(page);
  await panel.getByRole("button", { name: /^All \d+ goals$/ }).click();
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
  expect(await readFile(await download.path(), "utf8")).toBe("\uFEFFGoal,Visitors\r\nSignup,3\r\nDocs,2\r\n");
});
