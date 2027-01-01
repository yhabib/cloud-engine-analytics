import { expect, step, test } from "./helpers.ts";

test("settings: sites, add a site, confirm and cancel", async ({ page }) => {
  await step(page, "open the settings and see the sites of the fixture", async () => {
    await page.goto("/settings/");
    await expect(page.getByRole("heading", { name: "Settings", exact: true, level: 1 })).toBeVisible();
    const sites = page.locator("#sites-section");
    await expect(sites.getByRole("cell", { name: "landing", exact: true })).toBeVisible();
    await expect(sites.getByRole("cell", { name: "shop", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Access", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
    await expect(page.locator("main h2")).toHaveText(["Sites", "Access", "Goals", "Funnels", "Canister"]);
  });

  await step(page, "open the add-site form through #add-site", async () => {
    await page.goto("/settings/#add-site");
    await expect(page.getByRole("heading", { name: "Add a site" })).toBeVisible();
    await expect(page.getByLabel("Site ID")).toBeFocused();
  });

  await step(page, "add a site and see it listed", async () => {
    await page.getByLabel("Site ID").fill("blog");
    await page.locator("#site-origins-input").fill("https://blog.example");
    await page.getByRole("button", { name: "Create site" }).click();
    await expect(page.getByRole("status")).toHaveText("Site blog created.");
    await expect(page.locator("#sites-section").getByRole("cell", { name: "blog", exact: true })).toBeVisible();
  });

  await step(page, "reject an invalid site ID", async () => {
    await page.getByRole("button", { name: "Add a site", exact: true }).click();
    await page.getByLabel("Site ID").fill("Not Valid");
    await page.getByRole("button", { name: "Create site" }).click();
    await expect(
      page.getByText("A site ID has 1 to 64 characters: lowercase letters, digits and hyphens."),
    ).toBeVisible();
    await expect(page.getByLabel("Site ID")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#site-origins-input")).not.toHaveAttribute("aria-invalid");
  });

  await step(page, "open a confirmation dialog and cancel it", async () => {
    await page.getByRole("button", { name: "Actions for blog" }).click();
    await page.getByRole("menuitem", { name: "Remove site" }).click();
    const dialog = page.getByRole("dialog", { name: "Remove site blog?" });
    await expect(dialog).toBeVisible();
    const remove = dialog.getByRole("button", { name: "Remove", exact: true });
    await expect(remove).toBeDisabled();
    await dialog.getByLabel("Type blog to confirm").fill("blog");
    await expect(remove).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("#sites-section").getByRole("cell", { name: "blog", exact: true })).toBeVisible();
  });
});

test("settings: nothing overflows at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/settings/");
  await expect(page.locator("#sites-section").getByRole("cell", { name: "landing", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Account:/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Site:/ })).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: /^Account:/ }).click();
  await expect(page.getByRole("menuitem", { name: "Settings", exact: true })).toBeVisible();
});

test("settings: adding the anonymous principal as a viewer shows the canister's error", async ({ page }) => {
  await page.goto("/settings/");
  const access = page.locator("#access-section");
  await access.getByText("Add by principal").click();
  await access.getByRole("button", { name: "Add a viewer" }).click();
  const form = access.locator('[data-form="add-viewer"]');
  await expect(form.getByLabel("Site of the new viewer")).toBeFocused();
  await form.getByLabel("Site of the new viewer").selectOption("shop");
  await form.getByLabel("Principal of the new viewer").fill("2vxsx-fae");
  await form.getByRole("button", { name: "Add viewer" }).click();
  await expect(form.getByRole("alert")).toHaveText("invalid viewer");
  await expect(access.locator('[data-person="viewer:shop"]')).toHaveCount(0);
  await expect(access.getByRole("button", { name: /Remove viewer .* of shop/ })).toHaveCount(0);
});

test("settings: saving an invalid path pattern shows an error and saves nothing", async ({ page }) => {
  await page.goto("/settings/");
  const sites = page.locator("#sites-section");
  await expect(sites.getByRole("cell", { name: "landing", exact: true })).toBeVisible();
  await sites.getByRole("row", { name: /shop/ }).getByRole("button", { name: "Edit path patterns" }).click();
  const dialog = page.getByRole("dialog", { name: "Path patterns of shop" });
  await dialog.getByLabel("Path patterns").fill("no-slash");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Invalid path patterns: no-slash")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(sites.getByText("no-slash")).toHaveCount(0);
});

test("settings: each add form is behind its button, opens in place and closes on Cancel", async ({ page }) => {
  await page.goto("/settings/");
  for (const [section, label, field] of [
    ["#sites-section", "Add a site", "Site ID"],
    ["#goals-section", "Add a goal", "Name"],
    ["#funnels-section", "Add a funnel", "Name"],
  ]) {
    const box = page.locator(section);
    const open = box.getByRole("button", { name: label, exact: true });
    await expect(open).toBeVisible();
    await expect(box.getByLabel(field, { exact: true })).toHaveCount(0);
    await open.click();
    await expect(box.getByRole("heading", { name: label, exact: true })).toBeVisible();
    await expect(box.getByLabel(field, { exact: true })).toBeFocused();
    await box.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(box.getByLabel(field, { exact: true })).toHaveCount(0);
    await expect(open).toBeFocused();
  }
});

for (const width of [1440, 390]) {
  test(`settings, ${width} px: the menu of a site gives its script tag`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/settings/");
    const menu = page.getByRole("button", { name: "Actions for shop" });
    await menu.click();
    await expect(page.getByRole("menuitem")).toHaveText(["Script tag", "Delete all data", "Remove site"]);
    await page.getByRole("menuitem", { name: "Script tag" }).click();
    const dialog = page.getByRole("dialog", { name: "Script tag of shop" });
    const tag = dialog.locator("[data-snippet]");
    await expect(tag).toHaveText(
      /^<script defer src="[^"]+\/tracker\.js" data-site-id="shop" data-canister-url="https:\/\/rrkah-fqaaa-aaaaa-aaaaq-cai\.icp\.net"><\/script>$/,
    );
    await dialog.getByRole("radio", { name: "Page views, time on page and scroll depth" }).check();
    await expect(tag).toHaveText(/\/tracker\.auto\.js" data-site-id="shop"/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(menu).toBeFocused();
    // The choice is not kept.
    await menu.click();
    await page.getByRole("menuitem", { name: "Script tag" }).click();
    await expect(dialog.getByRole("radio", { name: "Page views", exact: true })).toBeChecked();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });
}
