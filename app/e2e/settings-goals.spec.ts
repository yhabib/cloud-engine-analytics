import { expect, step, test } from "./helpers.ts";

test("settings: add, reload, duplicate check and remove goals", async ({ page }) => {
  const goals = page.locator("#goals-section");

  await step(page, "open settings and see no goals yet", async () => {
    await page.goto("/settings/");
    await expect(goals.getByRole("heading", { name: "Goals", exact: true })).toBeVisible();
    await expect(goals.getByText("No goals yet.")).toBeVisible();
  });

  await step(page, "add an event goal and a path goal /docs/*", async () => {
    await goals.getByLabel("Name", { exact: true }).fill("Signup");
    await goals.getByLabel("Kind", { exact: true }).selectOption("event");
    await goals.getByLabel("Event name", { exact: true }).fill("signup");
    await goals.getByRole("button", { name: "Add", exact: true }).click();

    await expect(goals.getByRole("cell", { name: "Signup", exact: true })).toBeVisible();
    await expect(goals.getByRole("cell", { name: "Custom event", exact: true })).toBeVisible();
    await expect(goals.getByRole("cell", { name: "signup", exact: true })).toBeVisible();

    await goals.getByLabel("Name", { exact: true }).fill("Docs");
    await goals.getByLabel("Kind", { exact: true }).selectOption("path");
    await goals.getByLabel("Path", { exact: true }).fill("/docs/*");
    await goals.getByRole("button", { name: "Add", exact: true }).click();

    await expect(goals.getByRole("cell", { name: "Docs", exact: true })).toBeVisible();
    await expect(goals.getByRole("cell", { name: "Page path", exact: true })).toBeVisible();
    await expect(goals.getByRole("cell", { name: "/docs/*", exact: true })).toBeVisible();
  });

  await step(page, "reload and still see both goals", async () => {
    await page.reload();
    await expect(goals.getByRole("cell", { name: "Signup", exact: true })).toBeVisible();
    await expect(goals.getByRole("cell", { name: "Docs", exact: true })).toBeVisible();
  });

  await step(page, "a duplicate name shows the browser error and makes no call", async () => {
    await page.evaluate(() => localStorage.setItem("e2e-fail-set-goals", "unexpected call"));
    await goals.getByLabel("Name", { exact: true }).fill("Signup");
    await goals.getByLabel("Kind", { exact: true }).selectOption("event");
    await goals.getByLabel("Event name", { exact: true }).fill("signup");
    await goals.getByRole("button", { name: "Add", exact: true }).click();
    await expect(goals.getByRole("alert")).toHaveText("A goal with this name exists.");
    await page.evaluate(() => localStorage.removeItem("e2e-fail-set-goals"));
  });

  await step(page, "remove one goal", async () => {
    await goals.getByRole("button", { name: "Remove goal Signup" }).click();
    await expect(goals.getByRole("cell", { name: "Signup", exact: true })).toHaveCount(0);
    await expect(goals.getByRole("cell", { name: "Docs", exact: true })).toBeVisible();
  });
});

test("settings: 21st goal shows the 20 goals limit error", async ({ page }) => {
  await page.addInitScript(() => {
    const seeded = Array.from({ length: 20 }, (_, i) => ({
      name: `Goal ${i + 1}`,
      kind: { event: `ev_${i + 1}` },
      currency: null,
    }));
    localStorage.setItem("e2e-goals", JSON.stringify({ landing: seeded }));
  });
  await page.goto("/settings/");
  const goals = page.locator("#goals-section");
  await expect(goals.getByRole("cell", { name: "Goal 20", exact: true })).toBeVisible();

  await goals.getByLabel("Name", { exact: true }).fill("Goal 21");
  await goals.getByLabel("Event name", { exact: true }).fill("ev_21");
  await goals.getByRole("button", { name: "Add", exact: true }).click();
  await expect(goals.getByRole("alert")).toHaveText("A site has at most 20 goals.");
});

test("settings: canister error from setGoals is shown and form input stays", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("e2e-fail-set-goals", "invalid goal name: x");
  });
  await page.goto("/settings/");
  const goals = page.locator("#goals-section");
  await expect(goals.getByText("No goals yet.")).toBeVisible();

  await goals.getByLabel("Name", { exact: true }).fill("x");
  await goals.getByLabel("Event name", { exact: true }).fill("click");
  await goals.getByRole("button", { name: "Add", exact: true }).click();

  await expect(goals.getByRole("alert")).toHaveText("invalid goal name: x");
  await expect(goals.getByLabel("Name", { exact: true })).toHaveValue("x");
  await expect(goals.getByLabel("Event name", { exact: true })).toHaveValue("click");
});

test("settings: #goals-<site> selects that site in the Goals select", async ({ page }) => {
  await page.goto("/settings/#goals-shop");
  const goals = page.locator("#goals-section");
  await expect(goals.locator("#goals-site")).toHaveValue("shop");
});
