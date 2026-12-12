import type { Locator, Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const SIZES = [
  { name: "360 px", width: 360, height: 740 },
  { name: "1280 px", width: 1280, height: 800 },
];

// The sentence holds two menus, the site and the metric; the period is plain text and has buttons in the bar.
function sentence(page: Page) {
  return page.locator("#say");
}

function period(page: Page) {
  return page.getByRole("group", { name: "Period" });
}

async function inViewport(page: Page, box: Locator) {
  const rect = await box.boundingBox();
  const view = page.viewportSize();
  expect(rect, "the menu has a box").not.toBeNull();
  if (!rect || !view) return;
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(view.width);
  expect(rect.y + rect.height).toBeLessThanOrEqual(view.height);
}

for (const size of SIZES) {
  test(`site header: every menu stays inside the viewport at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(SITE);
    const chips = [
      sentence(page).getByRole("button", { name: "landing", exact: true }),
      sentence(page).getByRole("button", { name: /visitors|page views|sessions/ }),
    ];
    for (const chip of chips) {
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute("aria-haspopup", "menu");
    }
    for (const [at, chip] of chips.entries()) {
      await step(page, `open ${await chip.innerText()}`, async () => {
        await chip.click();
        // The site name opens the switcher of the bar; focus goes into its search and back to its button.
        if (at > 0) await expect(chip).toHaveAttribute("aria-expanded", "true");
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        await inViewport(page, menu);
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(at === 0 ? page.getByRole("button", { name: /^Site: landing/ }) : chip).toBeFocused();
      });
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("site header: S opens the site switcher, typing filters, Enter opens the match", async ({ page }) => {
  await page.goto(SITE);
  await expect(period(page).getByRole("button", { name: "Last 30 days" })).toHaveAttribute("aria-pressed", "true");
  const button = page.getByRole("button", { name: "Site: landing. Change the site." });
  await expect(button).toHaveAttribute("aria-haspopup", "menu");
  await page.keyboard.press("s");
  const menu = page.getByRole("menu", { name: "Sites" });
  await expect(menu).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const search = menu.getByRole("textbox", { name: "Search sites" });
  await expect(search).toBeFocused();
  await search.fill("nothing-like-it");
  await expect(menu.getByText("No site matches “nothing-like-it”.")).toBeVisible();
  await search.fill("LAND");
  const item = menu.getByRole("menuitem", { name: /landing/ });
  await expect(item).toHaveCount(1);
  await expect(item).toHaveAttribute("aria-current", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/site\/\?id=landing/);
  await expect(menu).toBeHidden();
});

test("site header: the site in the sentence opens the same menu, Escape closes it", async ({ page }) => {
  await page.goto(SITE);
  await sentence(page).getByRole("button", { name: "landing", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Sites" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("textbox", { name: "Search sites" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("site header: pick a metric and a range with the keyboard", async ({ page }) => {
  await page.goto(SITE);
  const metric = sentence(page).getByRole("button", { name: /visitors/ });

  await step(page, "pick the page views metric", async () => {
    await metric.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitemradio", { name: /^Visitors/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitemradio", { name: /^Page views/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/metric=views/);
    await expect(sentence(page).getByRole("button", { name: /page views/ })).toBeFocused();
  });

  await step(page, "the metric key 2 picks page views, 1 picks visitors", async () => {
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("1");
    await expect(page).not.toHaveURL(/metric=views/);
    await page.keyboard.press("2");
    await expect(page).toHaveURL(/metric=views/);
    await expect(sentence(page)).toContainText("page views");
  });
});

test("site header: the sentence has no period menu, the period buttons change the range", async ({ page }) => {
  await page.goto(SITE);
  await expect(sentence(page)).toContainText("in the last 30 days.", { useInnerText: true });
  await expect(sentence(page).getByRole("button", { name: /last 30 days/ })).toHaveCount(0);
  const buttons = period(page).getByRole("button");
  await expect(buttons.first()).toHaveText("Realtime");
  await expect(buttons.last()).toHaveText("Custom…");
  await expect(period(page).getByRole("button", { name: "Last 7 days" })).toHaveAttribute("title", "Last 7 days (W)");

  await period(page).getByRole("button", { name: "Last 7 days" }).click();
  await expect(page).toHaveURL(/range=7d/);
  await expect(period(page).getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "true");
  await expect(period(page).getByRole("button", { name: "Last 30 days" })).toHaveAttribute("aria-pressed", "false");
  await expect(sentence(page)).toContainText("in the last 7 days.", { useInnerText: true });
});

test("site header: the custom range dialog sets range, from and to", async ({ page }) => {
  await page.goto(SITE);
  await period(page).getByRole("button", { name: "Custom…" }).click();
  const dialog = page.getByRole("dialog", { name: "Custom range" });
  await expect(dialog).toBeVisible();

  await step(page, "a bad range shows an error", async () => {
    await dialog.getByLabel("From").fill("2026-02-10");
    await dialog.getByLabel("To").fill("2026-02-01");
    await dialog.getByRole("button", { name: "Apply" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Pick a start date on or before the end date.");
    await expect(dialog).toBeVisible();
  });

  await step(page, "apply a range", async () => {
    const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
    const from = await page.evaluate(() => new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10));
    const to = await page.evaluate(() => new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10));
    expect(to < today).toBe(true);
    await dialog.getByLabel("From").fill(from);
    await dialog.getByLabel("To").fill(to);
    await dialog.getByRole("button", { name: "Apply" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`range=custom&from=${from}&to=${to}`));
    await expect(sentence(page)).toContainText(/from .* to /);
    await expect(period(page).getByRole("button", { name: "Custom…" })).toHaveAttribute("aria-pressed", "true");
  });
});

test("site header: a range shortcut changes the range, the live count opens Realtime", async ({ page }) => {
  await page.goto(SITE);
  await expect(period(page).getByRole("button", { name: "Last 30 days" })).toHaveAttribute("aria-pressed", "true");

  await step(page, "press W", async () => {
    await page.keyboard.press("w");
    await expect(page).toHaveURL(/range=7d/);
    await expect(period(page).getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "true");
  });

  await step(page, "press S to open the site menu", async () => {
    await page.keyboard.press("s");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
  });

  await step(page, "click the live count", async () => {
    const live = page.getByRole("button", { name: /current visitors?$/ });
    await expect(live).toBeVisible();
    await live.click();
    await expect(page).toHaveURL(/range=realtime/);
    await expect(sentence(page)).toContainText("right now");
  });
});

test("site header: the Realtime headline gives the live count", async ({ page }) => {
  await page.goto(`${SITE}&range=realtime&metric=visitors`);
  expect((await sentence(page).innerText()).replace(/\s+/g, " ").replace(" .", ".").trim()).toBe(
    "landing has 3 visitors right now.",
  );
  await expect(sentence(page).getByRole("button", { name: /visitors|views|sessions|bounce/i })).toHaveCount(0);
  await expect(page.locator("#live")).toBeHidden();
  await expect(page.locator("body")).not.toContainText("so far today");

  await page.keyboard.press("d");
  await expect(sentence(page)).toContainText(" had ");
  await expect(page.locator("#live")).toBeVisible();

  await page.keyboard.press("r");
  await expect(page).toHaveURL(/range=realtime/);
});

test("site header: the shortcuts dialog opens and closes", async ({ page }) => {
  await page.goto(SITE);
  await expect(period(page).getByRole("button", { name: "Last 30 days" })).toHaveAttribute("aria-pressed", "true");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });

  await step(page, "open it with the button and close it with Close", async () => {
    await page.getByRole("button", { name: "Jump to" }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Show this list");
    await expect(dialog).not.toContainText("Search sites");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });

  await step(page, "open it with ? and close it with Escape", async () => {
    await page.keyboard.press("?");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  await step(page, "switching single keys off stops the letters", async () => {
    await page.getByRole("button", { name: "Jump to" }).click();
    await dialog.getByRole("switch", { name: "Single-key shortcuts" }).uncheck();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.keyboard.press("w");
    await expect(page).not.toHaveURL(/range=7d/);
    await expect(period(page).getByRole("button", { name: "Last 30 days" })).toHaveAttribute("aria-pressed", "true");
  });
});

for (const path of ["/", "/site/?id=landing"]) {
  test(`header nav: Sites, Settings, Docs, and Sites is current on ${path}`, async ({ page }) => {
    await page.goto(path);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveText(["Sites", "Settings", "Docs"]);
    await expect(nav.getByRole("link", { name: "Sites" })).toHaveAttribute("aria-current", "page");
  });
}

test("site header: the change line compares with the 30 days before and names the best day", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SITE}&range=30d`);
  const change = page.locator("#change");
  await expect(change).toHaveText(/^(Up|Down|The same as) /);
  await expect(change).toContainText("the 30 days before");
  await expect(change).toContainText("The best day was");
  await expect(sentence(page)).toHaveCSS("font-size", "40px");
});
