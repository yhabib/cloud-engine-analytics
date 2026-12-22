import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const palette = (page: Page) => page.getByRole("dialog", { name: "Jump to" });
const field = (page: Page) => palette(page).getByRole("combobox", { name: "Jump to" });
const option = (page: Page, name: string | RegExp) => palette(page).getByRole("option", { name });

test("palette: the Jump to button opens it, and it finds a site, a period, a panel and a setting", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByRole("group", { name: "Period" })).toBeVisible();

  await step(page, "the button opens the palette with the field in focus", async () => {
    await page.getByRole("button", { name: "Jump to" }).click();
    await expect(palette(page)).toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(option(page, /^landing/)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeHidden();
  });

  await step(page, "a period: the query finds it and Enter picks it", async () => {
    await field(page).fill("last 7");
    await expect(palette(page).getByRole("option")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(palette(page)).toBeHidden();
    await expect(page).toHaveURL(/range=7d/);
  });

  await step(page, "a panel: the page scrolls to it", async () => {
    await page.keyboard.press("Control+k");
    await field(page).fill("sources");
    await page.keyboard.press("Enter");
    await expect(palette(page)).toBeHidden();
    await expect(page.getByRole("heading", { name: "Sources", exact: true })).toBeInViewport();
  });

  await step(page, "the keyboard shortcuts open from the palette", async () => {
    await page.keyboard.press("Control+k");
    await field(page).fill("keyboard");
    await page.keyboard.press("Enter");
    const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(help).toBeVisible();
    await expect(help).toContainText("Jump to a site");
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();
  });

  await step(page, "a site: a click opens it with no page load", async () => {
    await page.keyboard.press("Control+k");
    await field(page).fill("shop");
    await option(page, /^shop/).click();
    await expect(palette(page)).toBeHidden();
    await expect(page).toHaveURL(/id=shop/);
  });

  await step(page, "a setting: Enter opens the section of the settings page", async () => {
    await page.keyboard.press("Control+k");
    await field(page).fill("settings goals");
    await expect(palette(page).getByRole("option")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings\/#goals-section$/);
    await expect(page.getByRole("heading", { name: "Goals", exact: true })).toBeInViewport();
  });
});

test("palette: the arrow keys move, Escape closes, and the single keys stay off while it is open", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByRole("group", { name: "Period" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();

  await step(page, "ArrowDown and ArrowUp move the selected row, and wrap", async () => {
    const options = palette(page).getByRole("option");
    await page.keyboard.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(field(page)).toHaveAttribute("aria-activedescendant", (await options.nth(1).getAttribute("id")) ?? "");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(options.last()).toHaveAttribute("aria-selected", "true");
    await expect(options.last()).toBeInViewport();
  });

  await step(page, "a letter goes to the field, not to a shortcut", async () => {
    await field(page).fill("");
    await page.keyboard.type("w");
    await expect(field(page)).toHaveValue("w");
    await expect(page).not.toHaveURL(/range=7d/);
  });

  await step(page, "no match shows a message", async () => {
    await field(page).fill("zzzz");
    await expect(palette(page)).toContainText("Nothing matches “zzzz”.");
    await page.keyboard.press("Enter");
    await expect(palette(page)).toBeVisible();
  });

  await step(page, "Escape closes it, and Ctrl+K opens and closes it", async () => {
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();
    await page.keyboard.press("Control+k");
    await expect(field(page)).toHaveValue("");
    await page.keyboard.press("Control+k");
    await expect(palette(page)).toBeHidden();
  });

  await step(page, "Ctrl+K opens it again also before the close event of the dialog", async () => {
    // requestClose() runs the same steps as Escape.
    for (const how of ["escape", "button"]) {
      await page.keyboard.press("Control+k");
      await expect(field(page)).toBeFocused();
      await field(page).fill("zzzz");
      await palette(page).evaluate(async (el: HTMLDialogElement, how) => {
        const closed = new Promise((done) => el.addEventListener("close", done, { once: true }));
        if (how === "escape") el.requestClose();
        else el.querySelector<HTMLButtonElement>(".palette-close")?.click();
        await Promise.resolve();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
        await closed;
      }, how);
      await expect(field(page), how).toHaveValue("");
      await expect(field(page), how).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(palette(page)).toBeHidden();
    }
  });
});

test("palette: the sites page and the settings page have it, with no period", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^landing/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Jump to" }).click();
  await expect(option(page, /^shop/)).toBeVisible();
  await expect(palette(page).getByRole("option", { name: "Today" })).toHaveCount(0);
  await field(page).fill("landing");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/site\/\?id=landing/);

  await page.goto("/settings/");
  await expect(page.getByRole("heading", { name: "Canister", exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  await field(page).fill("access");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/$/);
  await expect(page.getByRole("heading", { name: "Access", exact: true })).toBeInViewport();
});

test("palette: on a phone the button opens it, it fits the screen, and Close closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto(SITE);
  await page.getByRole("button", { name: "Jump to" }).click();
  await expect(palette(page)).toBeVisible();
  const box = await palette(page).boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(740);
  }
  const row = await option(page, /^shop/).boundingBox();
  expect(row?.height).toBeGreaterThanOrEqual(44);
  await option(page, "12 months").click();
  await expect(page).toHaveURL(/range=12m/);
  await page.getByRole("button", { name: "Jump to" }).click();
  await palette(page).getByRole("button", { name: "Close" }).click();
  await expect(palette(page)).toBeHidden();
});

test("palette: a metric command has the guard of its key (no visit duration for hours)", async ({ page }) => {
  await page.goto(`${SITE}&range=today`);
  await expect(page.getByRole("group", { name: "Period" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await field(page).fill("visit duration");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toBeHidden();
  await expect(page).not.toHaveURL(/metric=visit-duration/);

  await page.keyboard.press("Control+k");
  await field(page).fill("bounce rate");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/metric=bounce-rate/);
});
