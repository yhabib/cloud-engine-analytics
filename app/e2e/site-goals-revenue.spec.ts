import { expect, step, test } from "./helpers.ts";

test("site goals: revenue total and average for a goal with a currency", async ({ page }) => {
  await step(page, "add Purchase (USD) and Signup goals in settings", async () => {
    await page.goto("/settings/");
    const goals = page.locator("#goals-section");
    await goals.getByRole("button", { name: "Add a goal", exact: true }).click();
    await goals.getByLabel("Name", { exact: true }).fill("Purchase");
    await goals.getByLabel("Kind", { exact: true }).selectOption("event");
    await goals.getByLabel("Event name", { exact: true }).fill("purchase");
    await goals.getByLabel("Currency (optional)", { exact: true }).fill("USD");
    await goals.getByRole("button", { name: "Add", exact: true }).click();
    await expect(goals.getByRole("cell", { name: "Purchase", exact: true })).toBeVisible();

    await goals.getByRole("button", { name: "Add a goal", exact: true }).click();
    await goals.getByLabel("Name", { exact: true }).fill("Signup");
    await goals.getByLabel("Event name", { exact: true }).fill("signup");
    await goals.getByRole("button", { name: "Add", exact: true }).click();
    await expect(goals.getByRole("cell", { name: "Signup", exact: true })).toBeVisible();
  });

  await step(page, "the site page shows revenue only on Purchase", async () => {
    await page.goto("/site/?id=landing&range=30d");
    const panel = page.locator("#ledger-panel-goals");
    const purchase = panel.getByRole("listitem").filter({ hasText: "Purchase" });
    const cell = purchase.locator(".ledger-second");
    await expect(cell).toHaveText("$59.97");
    await expect(cell).toHaveAttribute("aria-label", /\$59\.97 revenue/);
    await expect(cell).toHaveAttribute("aria-label", /\$19\.99 average/);
    const signup = panel.getByRole("listitem").filter({ hasText: "Signup" });
    await expect(signup).toContainText("conversions");
    await expect(signup.locator(".ledger-second")).toHaveText("–");
  });
});
