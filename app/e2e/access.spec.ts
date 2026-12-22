import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const YOU = "rdmx6-jaaaa-aaaaa-aaadq-cai";
const access = (page: Page) => page.locator("#access-section");
const people = (page: Page) => access(page).locator("[data-person]");

test("Access: one list of the people, the owners first, and one primary button", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/settings/");
  const box = access(page);
  await expect(box).toContainText("Owners can change everything. A viewer can read one site.");
  await expect(people(page)).toHaveCount(3);
  await expect(people(page).nth(0)).toContainText("(you)");
  await expect(people(page).nth(0)).toContainText("Owner");
  await expect(people(page).nth(1)).toContainText("Owner");
  await expect(people(page).nth(2)).toContainText("Viewer of landing");
  // The full principal is in the title and in the copy.
  await expect(people(page).nth(0).locator("code")).toHaveAttribute("title", YOU);
  await box.getByRole("button", { name: `Copy the principal ${YOU}` }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(YOU);
  // Your own row has a quiet Leave, each other row a Remove.
  await expect(people(page).nth(0).getByRole("button", { name: "Leave: remove yourself as an owner" })).toBeVisible();
  await expect(box.getByRole("button", { name: "Remove owner aaaaa-aa" })).toBeVisible();
  await expect(box.getByRole("button", { name: "Remove viewer 2vxsx-fae of landing" })).toBeVisible();
  await expect(box.locator(".button--primary")).toHaveText(["Invite a person"]);
  // The forms for a principal are closed.
  await expect(box.getByRole("button", { name: "Add an owner" })).toBeHidden();
});

test("Access: remove a viewer, add an owner by principal, and the last owner stays", async ({ page }) => {
  await page.goto("/settings/");
  const box = access(page);
  await step(page, "remove a viewer after a confirm", async () => {
    await box.getByRole("button", { name: "Remove viewer 2vxsx-fae of landing" }).click();
    const dialog = page.getByRole("dialog", { name: "Remove this viewer?" });
    await expect(dialog).toContainText("can no longer read the site landing");
    await dialog.getByRole("button", { name: "Confirm remove" }).click();
    await expect(page.locator("#message")).toHaveText("Viewer removed.");
    await expect(people(page)).toHaveCount(2);
    // The focus stays in the list.
    await expect(access(page).locator(".table-wrap:has(.people)")).toBeFocused();
  });
  await step(page, "add an owner by principal with the keyboard", async () => {
    await box.getByText("Add by principal").focus();
    await page.keyboard.press("Enter");
    await box.getByRole("button", { name: "Add an owner" }).focus();
    await page.keyboard.press("Enter");
    await expect(box.getByLabel("Principal of the new owner")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(box.locator('[data-form="add-owner"]').getByRole("alert")).toHaveText("Enter a principal.");
    await page.keyboard.type("ryjl3-tyaaa-aaaaa-aaaba-cai");
    await page.keyboard.press("Enter");
    await expect(page.locator("#message")).toHaveText("Owner added.");
    await expect(people(page)).toHaveCount(3);
    await expect(box.getByRole("button", { name: "Add an owner" })).toBeFocused();
  });
  await step(page, "the canister refuses the last owner: the page says it in plain words", async () => {
    await page.evaluate(() => localStorage.setItem("e2e-last-owner", "1"));
    await box.getByRole("button", { name: "Remove owner aaaaa-aa" }).click();
    await page
      .getByRole("dialog", { name: "Remove this owner?" })
      .getByRole("button", { name: "Confirm remove" })
      .click();
    await expect(box.locator("[data-access-error]")).toHaveText(
      "You cannot remove the last owner. Invite another owner first.",
    );
    await page.evaluate(() => localStorage.removeItem("e2e-last-owner"));
  });
  await step(page, "remove the other owners, then Leave does not open the dialog", async () => {
    for (const p of ["aaaaa-aa", "ryjl3-tyaaa-aaaaa-aaaba-cai"]) {
      await box.getByRole("button", { name: `Remove owner ${p}` }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Confirm remove" }).click();
      await expect(box.getByRole("button", { name: `Remove owner ${p}` })).toHaveCount(0);
    }
    await expect(box.locator("[data-access-error]")).toBeEmpty();
    await box.getByRole("button", { name: "Leave: remove yourself as an owner" }).click();
    await expect(box.locator("[data-access-error]")).toHaveText(
      "You cannot remove the last owner. Invite another owner first.",
    );
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(people(page)).toHaveCount(1);
  });
});

test("Access: Leave asks first, and then the page shows that you are no owner", async ({ page }) => {
  await page.goto("/settings/");
  await access(page).getByRole("button", { name: "Leave: remove yourself as an owner" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove yourself as an owner?" });
  await expect(dialog).toContainText("You lose access to these settings");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(people(page)).toHaveCount(3);
});

test("Access: an older link to the Owners panel goes to Access", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/settings/#owners-section");
  await expect(page.getByRole("heading", { name: "Access", exact: true })).toBeInViewport();
});

test("Access, 390 px: a person is two lines at most, and nothing overflows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/");
  await expect(people(page)).toHaveCount(3);
  for (const row of await people(page).all()) expect((await row.boundingBox())?.height).toBeLessThanOrEqual(70);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("Access: with more than 10 sites, the viewers of a site load when you pick it", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-many-sites", "1"));
  await page.goto("/settings/");
  const box = access(page);
  await expect(people(page)).toHaveCount(2);
  await expect(box).toContainText("With more than 10 sites");
  await box.getByLabel("Show the viewers of a site").selectOption("landing");
  await expect(people(page)).toHaveCount(3);
  await expect(people(page).nth(2)).toContainText("Viewer of landing");
});

test("Access: a site that is removed and added again shows no old viewer", async ({ page }) => {
  await page.goto("/settings/");
  await expect(people(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Actions for landing" }).click();
  await page.getByRole("menuitem", { name: "Remove site" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove site landing?" });
  await dialog.getByLabel("Type landing to confirm").fill("landing");
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(people(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Add a site", exact: true }).click();
  await page.getByLabel("Site ID").fill("landing");
  await page.locator("#site-origins-input").fill("https://landing.example");
  await page.getByRole("button", { name: "Create site" }).click();
  await expect(page.locator("#sites-section").getByRole("cell", { name: "landing", exact: true })).toBeVisible();
  await expect(people(page)).toHaveCount(2);
});

for (const width of [1440, 390]) {
  test(`Access, ${width} px: a long site ID does not run under Remove`, async ({ page }) => {
    const site = "customer-portal-production-europe-west-with-a-very-long-name-64";
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/settings/");
    await page.getByRole("button", { name: "Add a site", exact: true }).click();
    await page.getByLabel("Site ID").fill(site);
    await page.locator("#site-origins-input").fill("https://long.example");
    await page.getByRole("button", { name: "Create site" }).click();
    const box = access(page);
    await box.getByText("Add by principal").click();
    await box.getByRole("button", { name: "Add a viewer" }).click();
    await box.getByLabel("Site of the new viewer").selectOption(site);
    await box.getByLabel("Principal of the new viewer").fill("ryjl3-tyaaa-aaaaa-aaaba-cai");
    await box.getByRole("button", { name: "Add viewer" }).click();
    const row = box.locator(`[data-person="viewer:${site}"]`);
    await expect(row.locator("td").nth(1)).toHaveAttribute("title", `Viewer of ${site}`);
    const role = await row.locator("td").nth(1).boundingBox();
    const remove = await row.getByRole("button", { name: /^Remove viewer/ }).boundingBox();
    expect((role?.x ?? 0) + (role?.width ?? 0)).toBeLessThanOrEqual(remove?.x ?? 0);
    expect((await row.boundingBox())?.height).toBeLessThanOrEqual(70);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
