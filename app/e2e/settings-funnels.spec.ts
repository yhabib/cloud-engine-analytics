import { expect, step, test } from "./helpers.ts";

test("settings: add, reorder steps, reload, errors and remove funnels", async ({ page }) => {
  const funnels = page.locator("#funnels-section");
  const add = funnels.getByRole("button", { name: "Add funnel", exact: true });

  await step(page, "open settings and see no funnels yet", async () => {
    await page.goto("/settings/");
    await expect(funnels.getByRole("heading", { name: "Funnels", exact: true })).toBeVisible();
    await expect(funnels.getByText("No funnels yet.")).toBeVisible();
  });

  await step(page, "build a 3-step funnel with Add step, move and remove", async () => {
    await funnels.getByRole("button", { name: "Add a funnel", exact: true }).click();
    await funnels.getByLabel("Name", { exact: true }).fill("Checkout");
    await funnels.getByLabel("Step 1 event name", { exact: true }).fill("add_to_cart");
    await funnels.getByLabel("Step 2 kind", { exact: true }).selectOption("path");
    await funnels.getByLabel("Step 2 path", { exact: true }).fill("/checkout/*");
    await expect(funnels.getByRole("button", { name: "Move step 1 up" })).toBeDisabled();
    await expect(funnels.getByRole("button", { name: "Remove step 1" })).toBeDisabled();
    await funnels.getByRole("button", { name: "Add step", exact: true }).click();
    await funnels.getByLabel("Step 3 event name", { exact: true }).fill("purchase");
    await expect(funnels.getByRole("button", { name: "Move step 3 down" })).toBeDisabled();

    // Move step 3 up, so the path comes last, then move it back.
    await funnels.getByRole("button", { name: "Move step 3 up" }).click();
    await expect(funnels.getByLabel("Step 2 event name", { exact: true })).toHaveValue("purchase");
    await expect(funnels.getByLabel("Step 3 path", { exact: true })).toHaveValue("/checkout/*");
    await funnels.getByRole("button", { name: "Move step 2 down" }).click();
    await expect(funnels.getByLabel("Step 2 path", { exact: true })).toHaveValue("/checkout/*");

    // Remove the last step and add it back.
    await funnels.getByRole("button", { name: "Remove step 3" }).click();
    await expect(funnels.getByLabel("Step 3 event name", { exact: true })).toHaveCount(0);
    await funnels.getByRole("button", { name: "Add step", exact: true }).click();
    await funnels.getByLabel("Step 3 event name", { exact: true }).fill("purchase");

    await add.click();
    const row = funnels.getByRole("row", { name: /Checkout/ });
    await expect(row.getByRole("cell", { name: "Checkout", exact: true })).toBeVisible();
    await expect(row.getByRole("listitem")).toHaveText([
      "Custom event: add_to_cart",
      "Page path: /checkout/*",
      "Custom event: purchase",
    ]);
    await expect(funnels.getByRole("button", { name: "Add a funnel", exact: true })).toBeFocused();
    await expect(funnels.getByLabel("Name", { exact: true })).toHaveCount(0);
  });

  await step(page, "reload and still see it", async () => {
    await page.reload();
    await expect(funnels.getByRole("cell", { name: "Checkout", exact: true })).toBeVisible();
  });

  await step(page, "a duplicate name shows the browser error and makes no call", async () => {
    await page.evaluate(() => localStorage.setItem("e2e-fail-set-funnels", "unexpected call"));
    await funnels.getByRole("button", { name: "Add a funnel", exact: true }).click();
    await funnels.getByLabel("Name", { exact: true }).fill("Checkout");
    await funnels.getByLabel("Step 1 event name", { exact: true }).fill("a");
    await funnels.getByLabel("Step 2 event name", { exact: true }).fill("b");
    await add.click();
    await expect(funnels.getByRole("alert")).toHaveText("A funnel with this name exists.");
  });

  await step(page, "a canister error is shown and the form stays", async () => {
    await page.evaluate(() => localStorage.setItem("e2e-fail-set-funnels", "too many funnels"));
    await funnels.getByLabel("Name", { exact: true }).fill("Other");
    await add.click();
    await expect(funnels.getByRole("alert")).toHaveText("too many funnels");
    await expect(funnels.getByLabel("Name", { exact: true })).toHaveValue("Other");
    await page.evaluate(() => localStorage.removeItem("e2e-fail-set-funnels"));
  });

  await step(page, "remove the funnel", async () => {
    await funnels.getByRole("button", { name: "Remove funnel Checkout" }).click();
    await expect(funnels.getByText("No funnels yet.")).toBeVisible();
  });
});

test("settings: #funnels-<site> selects that site in the Funnels select", async ({ page }) => {
  await page.goto("/settings/#funnels-shop");
  await expect(page.locator("#funnels-section").locator("#funnels-site")).toHaveValue("shop");
});
