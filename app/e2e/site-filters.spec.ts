import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

const tile = (page: import("@playwright/test").Page) =>
  page
    .getByRole("group", { name: "Metrics" })
    .getByRole("button", { name: /^Visitors / })
    .locator(".metric-num");
const filters = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Filters" });

test("a row filters the report, the address keeps it and the chip removes it", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  await expect(filters(page)).toHaveCount(0);
  await expect(tile(page)).not.toHaveText("");
  const before = Number((await tile(page).textContent())?.replace(/\D/g, ""));
  expect(before).toBeGreaterThan(0);

  await page.getByRole("button", { name: "/docs/", exact: true }).first().click();
  const bar = filters(page);
  await expect(bar).toContainText("Page");
  await expect(bar).toContainText("/docs/");
  await expect(page).toHaveURL(/f\.path=%2Fdocs%2F/);
  await expect(async () => {
    const after = Number((await tile(page).textContent())?.replace(/\D/g, ""));
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0);
  }).toPass();

  await page.reload();
  await expect(filters(page)).toContainText("/docs/");

  await page.getByRole("button", { name: "Remove filter Page /docs/" }).click();
  await expect(filters(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/f\.path/);
  await expect(async () => {
    expect(Number((await tile(page).textContent())?.replace(/\D/g, ""))).toBe(before);
  }).toPass();
});

test("filters over a long range show the 90 days notice", async ({ page }) => {
  await page.goto(`${SITE}&range=12m&f.browser=Firefox`);
  const bar = filters(page);
  await expect(bar).toContainText("Browser");
  await expect(bar).toContainText("Firefox");
  await expect(bar.getByText("Filters use the last 90 days. Remove the filters to see older days.")).toBeVisible();
});

test("an invalid filter shows no filter bar", async ({ page }) => {
  await page.goto(`${SITE}&range=30d&f.nope=x`);
  await expect(tile(page)).toBeVisible();
  await expect(filters(page)).toHaveCount(0);
});

test("Realtime hides the filter bar and keeps the filter in the address", async ({ page }) => {
  await page.goto(`${SITE}&range=realtime&f.path=/docs/`);
  await expect(page.locator(".metric-window")).toBeVisible();
  await expect(filters(page)).toHaveCount(0);
  await expect(page).toHaveURL(/f\.path=/);
});

test("the row button and the remove button work with the keyboard", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  const row = page.getByRole("button", { name: "/docs/", exact: true }).first();
  await row.focus();
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  const remove = page.getByRole("button", {
    name: "Remove filter Page /docs/",
  });
  await expect(remove).toBeVisible();
  await remove.focus();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(filters(page)).toHaveCount(0);
});

async function clickValue(row: import("@playwright/test").Locator) {
  // The button is stretched over the row, so click the point of the value cell.
  await row.scrollIntoViewIfNeeded();
  const box = (await row.locator(".ledger-value").boundingBox())!;
  await row.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("a click on the value of a row filters, the row is pressed and a second click removes it", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "/docs/", exact: true }) })
    .first();
  await clickValue(row);
  await expect(page).toHaveURL(/f\.path=%2Fdocs%2F/);
  const pressed = page.getByRole("button", { name: "/docs/", exact: true }).first();
  await expect(pressed).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".ledger-check")).toBeVisible();
  await clickValue(row);
  await expect(page).not.toHaveURL(/f\.path/);
  await expect(row.locator(".ledger-check")).toHaveCount(0);
});

const menu = (page: import("@playwright/test").Page) => page.getByRole("dialog", { name: "Filter" });
const open = async (page: import("@playwright/test").Page) => {
  await page.goto(`${SITE}&range=30d`);
  const button = page.getByRole("button", { name: "Filter", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("textbox", { name: "Search values" })).toBeFocused();
};

test("the Filter button opens the menu and a value adds the filter", async ({ page }) => {
  await open(page);
  await expect(menu(page).getByRole("tab", { name: "Page", selected: true })).toBeVisible();
  await menu(page)
    .getByRole("button", { name: /^\/docs\/ \d/ })
    .click();
  await expect(menu(page)).toBeHidden();
  await expect(filters(page)).toContainText("/docs/");
  await expect(page).toHaveURL(/f\.path=%2Fdocs%2F/);
});

test("the F key opens the menu and the tick adds a second value", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  await expect(page.getByRole("button", { name: "Filter", exact: true })).toBeEnabled();
  await page.keyboard.press("f");
  await expect(menu(page)).toBeVisible();
  await menu(page).getByRole("button", { name: "Add /docs/" }).click();
  await expect(menu(page)).toBeVisible();
  await expect(page).toHaveURL(/f\.path=%2Fdocs%2F/);
  await expect(menu(page).getByRole("button", { name: "Remove /docs/" })).toHaveAttribute("aria-pressed", "true");
  await menu(page)
    .getByRole("button", { name: /^Add \// })
    .first()
    .click();
  await expect(page).toHaveURL(/f\.path=.*f\.path=|f\.path=[^&]*&f\.path=/);
});

test("is not excludes a value and writes ! in the address", async ({ page }) => {
  await open(page);
  await menu(page).getByRole("button", { name: "is not", exact: true }).click();
  await menu(page)
    .getByRole("button", { name: /^\/docs\/ \d/ })
    .click();
  await expect(menu(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Page is not /docs/", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove filter Page is not /docs/", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/f\.path=%21%2Fdocs%2F/);
});

test("contains applies a real contains filter and writes ~ in the address", async ({ page }) => {
  await open(page);
  await menu(page).getByRole("button", { name: "contains", exact: true }).click();
  await expect(menu(page).getByText("Only the values of the loaded report are searched.")).toHaveCount(0);
  await page.keyboard.type("docs");
  await expect(menu(page).getByText(/^\d+ pages? match(es)?$/)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Page contains docs", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/f\.path=%7Edocs/);

  await page.goto(`${SITE}&range=30d&f.path=~docs`);
  await expect(page.getByRole("button", { name: "Page contains docs", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Page contains docs", exact: true }).click();
  await expect(menu(page).getByRole("button", { name: "contains", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(menu(page).getByRole("textbox", { name: "Search values" })).toHaveValue("docs");
});

test("contains on a named dimension uses the loaded values and disables with no match", async ({ page }) => {
  await open(page);
  await menu(page).getByRole("tab", { name: "Screen", exact: true }).click();
  await menu(page).getByRole("button", { name: "contains", exact: true }).click();
  await expect(menu(page).getByText("Only the values of the loaded report are searched.")).toBeVisible();
  await page.keyboard.type("zzzzqq");
  await expect(menu(page).getByRole("button", { name: /contains “zzzzqq”/ })).toBeDisabled();
  await expect(menu(page).getByText("No loaded screen matches “zzzzqq”.")).toBeVisible();
});

test("Entry page filters the report and writes f.entryPage", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  await expect(tile(page)).not.toHaveText("");
  const before = Number((await tile(page).textContent())?.replace(/\D/g, ""));
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await expect(menu(page)).toBeVisible();
  await menu(page).getByRole("tab", { name: "Entry page", exact: true }).click();
  await menu(page)
    .getByRole("button", { name: /^\/docs\/ \d/ })
    .click();
  await expect(menu(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Entry page is /docs/", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/f\.entryPage=%2Fdocs%2F/);
  await expect(async () => {
    const after = Number((await tile(page).textContent())?.replace(/\D/g, ""));
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0);
  }).toPass();
});

test("Escape closes the menu and focus goes back to the button; typing does not trigger shortcuts", async ({
  page,
}) => {
  await open(page);
  await page.keyboard.type("rdx");
  await expect(menu(page).getByRole("textbox", { name: "Search values" })).toHaveValue("rdx");
  await expect(page).not.toHaveURL(/range=realtime/);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Filter", exact: true })).toBeFocused();
});

const chipOpen = (page: import("@playwright/test").Page) => page.getByRole("button", { name: /^Page is \/docs\/$/ });

test("a click on a chip opens the menu on its dimension and a new value updates the chip and the address", async ({
  page,
}) => {
  await page.goto(`${SITE}&range=30d&f.path=/docs/`);
  await chipOpen(page).click();
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("tab", { name: "Page", selected: true })).toBeVisible();
  await expect(menu(page).getByRole("button", { name: "Remove /docs/" })).toHaveAttribute("aria-pressed", "true");
  await menu(page).getByRole("tab", { name: "Browser" }).click();
  await menu(page)
    .getByRole("button", { name: /^Firefox \d/ })
    .click();
  await expect(menu(page)).toBeHidden();
  await expect(filters(page)).toContainText("Firefox");
  await expect(page).toHaveURL(/f\.browser=Firefox/);
});

test("x removes one filter and Clear all removes every filter", async ({ page }) => {
  await page.goto(`${SITE}&range=30d&f.path=/docs/&f.browser=Firefox`);
  await expect(filters(page)).toContainText("Firefox");
  await page.getByRole("button", { name: "Remove filter Browser Firefox" }).click();
  await expect(page).not.toHaveURL(/f\.browser/);
  await expect(page).toHaveURL(/f\.path/);
  await expect(filters(page)).toContainText("/docs/");
  await page.goto(`${SITE}&range=30d&f.path=/docs/&f.browser=Firefox`);
  await filters(page).getByRole("button", { name: "Clear all" }).click();
  await expect(filters(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/f\./);
});

test("the chip open button works with the keyboard", async ({ page }) => {
  await page.goto(`${SITE}&range=30d&f.path=/docs/`);
  await chipOpen(page).focus();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(chipOpen(page)).toBeFocused();
});

test("Back removes the last filter and the last change of period, and a metric adds no step", async ({ page }) => {
  await page.goto(`${SITE}&range=30d`);
  await expect(tile(page)).not.toHaveText("");
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await expect(page).toHaveURL(/range=7d/);
  await page.getByRole("button", { name: "/docs/", exact: true }).first().click();
  await expect(filters(page)).toContainText("/docs/");
  await page
    .getByRole("group", { name: "Metrics" })
    .getByRole("button", { name: /^Page views / })
    .click();
  await expect(page).toHaveURL(/metric=views/);

  await page.goBack();
  await expect(page).toHaveURL(/range=7d/);
  await expect(page).not.toHaveURL(/f\.path/);
  await expect(filters(page)).toHaveCount(0);
  await expect(tile(page)).not.toHaveText("");

  await page.goBack();
  await expect(page).toHaveURL(/range=30d/);
  await expect(page.getByRole("button", { name: "30 days", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.goForward();
  await expect(page).toHaveURL(/range=7d/);
  await expect(page.getByRole("button", { name: "7 days", exact: true })).toHaveAttribute("aria-pressed", "true");
});
