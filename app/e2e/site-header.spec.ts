import type { Locator, Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const SIZES = [
  { name: "360 px", width: 360, height: 740 },
  { name: "1280 px", width: 1280, height: 800 },
];

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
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
    // Under 900 px the period is a menu too.
    const chips = [
      page.getByRole("button", { name: /^vs / }),
      ...(size.width < 900 ? [page.getByRole("button", { name: "30 days", exact: true })] : []),
    ];
    for (const chip of chips) {
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute("aria-haspopup", "menu");
    }
    for (const chip of chips) {
      await step(page, `open ${await chip.innerText()}`, async () => {
        await chip.click();
        await expect(chip).toHaveAttribute("aria-expanded", "true");
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        await inViewport(page, menu);
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(chip).toBeFocused();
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
  await expect(period(page).getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
  const button = page.getByRole("button", { name: "Site: landing. Change the site." });
  await expect(button).toHaveAttribute("aria-haspopup", "dialog");
  await page.keyboard.press("s");
  const menu = page.getByRole("dialog", { name: "Sites" });
  await expect(menu).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const search = menu.getByRole("textbox", { name: "Search sites" });
  await expect(search).toBeFocused();
  await search.fill("nothing-like-it");
  await expect(menu.getByText("No site matches “nothing-like-it”.")).toBeVisible();
  await search.fill("LAND");
  const item = menu.getByRole("link", { name: /landing/ });
  await expect(item).toHaveCount(1);
  await expect(item).toHaveAttribute("aria-current", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/site\/\?id=landing/);
  await expect(menu).toBeHidden();
});

test("site header: the keys 1 to 6 pick the metric, and C does nothing", async ({ page }) => {
  await page.goto(SITE);
  const tiles = page.getByRole("group", { name: "Metrics" });
  await expect(tiles.getByRole("button", { name: /^Visitors/ })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("2");
  await expect(page).toHaveURL(/metric=views/);
  await expect(tiles.getByRole("button", { name: /^Page views/ })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("1");
  await expect(page).not.toHaveURL(/metric=views/);
  await page.keyboard.press("c");
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("site header: the heading is for a screen reader, the period buttons change the range", async ({ page }) => {
  await page.goto(SITE);
  await expect(heading(page)).toHaveText("landing, Last 30 days");
  await expect(heading(page)).toHaveClass(/visually-hidden/);
  await expect(page).toHaveTitle("landing · Last 30 days");
  await expect(page.locator(".say-h1")).toHaveCount(0);
  const buttons = period(page).getByRole("button");
  await expect(buttons).toHaveText(["Today", "Yesterday", "7 days", "30 days", "This month", "12 months", "Custom"]);
  await expect(period(page).getByRole("button", { name: "7 days" })).toHaveAttribute("title", "Last 7 days (W)");

  await period(page).getByRole("button", { name: "7 days" }).click();
  await expect(page).toHaveURL(/range=7d/);
  await expect(period(page).getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  await expect(period(page).getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "false");
  await expect(heading(page)).toHaveText("landing, Last 7 days");
});

test("site header: the custom range dialog sets range, from and to", async ({ page }) => {
  await page.goto(SITE);
  await period(page).getByRole("button", { name: "Custom" }).click();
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
    await expect(heading(page)).toHaveText("landing, Custom range");
    await expect(period(page).getByRole("button", { name: "Custom" })).toHaveAttribute("aria-pressed", "true");
  });
});

test("site header: a range shortcut changes the range, the live count opens Realtime", async ({ page }) => {
  await page.goto(SITE);
  await expect(period(page).getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");

  await step(page, "press W", async () => {
    await page.keyboard.press("w");
    await expect(page).toHaveURL(/range=7d/);
    await expect(period(page).getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  });

  await step(page, "press S to open the site menu", async () => {
    await page.keyboard.press("s");
    await expect(page.getByRole("dialog", { name: "Sites" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Sites" })).toBeHidden();
  });

  await step(page, "click the live count", async () => {
    const live = page.getByRole("button", { name: /online$/ });
    await expect(live).toBeVisible();
    await expect(live).toHaveAttribute("aria-pressed", "false");
    await live.click();
    await expect(page).toHaveURL(/range=realtime/);
    await expect(live).toHaveAttribute("aria-pressed", "true");
    await expect(heading(page)).toHaveText("landing, Realtime");
  });
});

test("site header: Realtime keeps the live count, pressed, and no period is pressed", async ({ page }) => {
  await page.goto(`${SITE}&range=realtime&metric=visitors`);
  const live = page.locator("#live");
  await expect(live).toHaveText("3 online");
  await expect(live).toHaveAttribute("aria-pressed", "true");
  await expect(period(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(period(page).getByRole("button", { name: "Realtime" })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("so far today");

  await page.keyboard.press("d");
  await expect(page).toHaveURL(/range=today/);
  await expect(live).toHaveAttribute("aria-pressed", "false");

  await page.keyboard.press("r");
  await expect(page).toHaveURL(/range=realtime/);

  await step(page, "a click on the pressed count goes back to the default period", async () => {
    await live.click();
    await expect(page).toHaveURL(/range=30d/);
    await expect(period(page).getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
  });
});

test("site header: the shortcuts dialog opens and closes", async ({ page }) => {
  await page.goto(SITE);
  await expect(period(page).getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });

  await step(page, "open it with ? and close it with Close", async () => {
    await page.keyboard.press("?");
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
    await page.keyboard.press("?");
    await dialog.getByRole("switch", { name: "Single-key shortcuts" }).uncheck();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.keyboard.press("w");
    await expect(page).not.toHaveURL(/range=7d/);
    await expect(period(page).getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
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

test("header nav: a signed-out visitor has no link to Settings", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.goto(SITE);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["Sites", "Docs"]);
});

test("site header: the numbers start at the top, on flat paper", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SITE}&range=30d`);
  const tile = page.locator("#metrics [data-metric]").first();
  await expect(tile).toBeVisible();
  expect((await tile.boundingBox())?.y).toBeLessThanOrEqual(150);
  const grounds = await page.evaluate(() =>
    [".dash-page", ".dash-page::before"].map((sel) => {
      const [el, pseudo] = sel.split("::");
      return getComputedStyle(document.querySelector(el) as Element, pseudo ? `::${pseudo}` : undefined)
        .backgroundImage;
    }),
  );
  expect(grounds).toEqual(["none", "none"]);
});

test("site header: the control row is one row at a content width of 1120 px", async ({ page }) => {
  await page.setViewportSize({ width: 1184, height: 800 });
  await page.goto(`${SITE}&range=30d`);
  await expect(page.locator("#live")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const tops = await page.evaluate(() =>
    ["#live", ".bar .tool-btn", ".bar .seg", ".bar .cmp-btn"].map(
      (sel) => (document.querySelector(sel) as HTMLElement).getBoundingClientRect().top,
    ),
  );
  const [live, filter, seg, compare] = tops;
  expect(Math.abs(live - filter)).toBeLessThanOrEqual(1);
  // The controls have different heights and one centre line.
  expect(Math.abs(seg - filter)).toBeLessThanOrEqual(8);
  expect(Math.abs(compare - filter)).toBeLessThanOrEqual(8);
  expect((await page.locator(".bar-in").boundingBox())?.height).toBeLessThanOrEqual(56);
});

test("site header: at 390 px the period is one menu button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}&range=30d`);
  await expect(period(page)).toBeHidden();
  const button = page.getByRole("button", { name: "30 days", exact: true });
  await expect(button).toBeVisible();
  expect((await page.locator(".bar-in").boundingBox())?.height).toBeLessThanOrEqual(52);
  await button.click();
  const menu = page.getByRole("menu", { name: "Period" });
  await expect(menu.getByRole("menuitemradio")).toHaveCount(7);
  await expect(menu.getByRole("menuitemradio", { name: /^30 days/ })).toHaveAttribute("aria-checked", "true");
  await menu.getByRole("menuitemradio", { name: /^7 days/ }).click();
  await expect(page).toHaveURL(/range=7d/);
  await expect(page.getByRole("button", { name: "7 days", exact: true })).toBeVisible();
  // The live count and the filter keep their names for a screen reader.
  await expect(page.getByRole("button", { name: /online$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Filter" })).toBeVisible();
});

test("site header: the foot of the chart compares with the 30 days before and names the best day", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SITE}&range=30d`);
  const change = page.locator(".overview-foot #change");
  await expect(change).toHaveText(/^(Up|Down|The same as) /);
  await expect(change).toContainText("the 30 days before");
  await expect(change).toContainText("The best day was");
});
