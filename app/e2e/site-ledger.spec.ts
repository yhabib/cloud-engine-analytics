import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

// Each panel: its tabs in order, and the first row label of each tab in the fixture.
const PANELS = [
  {
    name: "Sources",
    tabs: [
      ["Channels", "Referral"],
      ["Referrers", "news.example"],
      ["Source", "newsletter"],
      ["Medium", "email"],
      ["Campaign", "spring"],
      ["Ref", "friend"],
    ],
  },
  {
    name: "Pages",
    tabs: [
      ["Top pages", "/"],
      ["Entry pages", "/"],
      ["Exit pages", "/pricing"],
      ["Bounce rate", "/"],
      ["Engagement", "/"],
    ],
  },
] as const;

async function expectSelected(page: Page, tablist: Locator, title: string, firstRow: string) {
  const tab = tablist.getByRole("tab", { name: title, exact: true });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toHaveAttribute("tabindex", "0");
  const panelId = await tab.getAttribute("aria-controls");
  const panel = page.locator(`[id="${panelId}"]`);
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("tabpanel")).toHaveCount(0);
  await expect(panel.locator(".ledger-row").first().locator(".ledger-key")).toHaveText(firstRow);
}

for (const panel of PANELS) {
  test(`${panel.name}: select every tab with the mouse`, async ({ page }) => {
    await page.goto(SITE);
    const tablist = page.getByRole("tablist", {
      name: panel.name,
      exact: true,
    });
    for (const [title, first] of panel.tabs) {
      await tablist.getByRole("tab", { name: title, exact: true }).click();
      await expectSelected(page, tablist, title, first);
      await expect(tablist.getByRole("tab", { selected: true })).toHaveCount(1);
    }
  });

  test(`${panel.name}: select every tab with the arrow keys, Home and End`, async ({ page }) => {
    await page.goto(SITE);
    const tablist = page.getByRole("tablist", {
      name: panel.name,
      exact: true,
    });
    await tablist.getByRole("tab").first().focus();
    for (const [title, first] of panel.tabs.slice(1)) {
      await page.keyboard.press("ArrowRight");
      await expectSelected(page, tablist, title, first);
      await expect(tablist.getByRole("tab", { name: title, exact: true })).toBeFocused();
    }
    const [firstTab, firstRow] = panel.tabs[0];
    await page.keyboard.press("ArrowRight");
    await expectSelected(page, tablist, firstTab, firstRow);
    await page.keyboard.press("ArrowLeft");
    const last = panel.tabs[panel.tabs.length - 1];
    await expectSelected(page, tablist, last[0], last[1]);
    await page.keyboard.press("Home");
    await expectSelected(page, tablist, firstTab, firstRow);
    await page.keyboard.press("End");
    await expectSelected(page, tablist, last[0], last[1]);
  });
}

test("pages: bounce rates are percentages", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Bounce rate", exact: true }).click();
  const panel = page.locator("#ledger-panel-bounce-pages");
  await expect(panel.locator(".ledger-value").first()).toHaveText("29%");
});

test("pages: entry pages list the sessions that start on each page", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Entry pages", exact: true }).click();
  const rows = page.locator("#ledger-panel-entry-pages .ledger-row");
  await expect(rows).toHaveCount(3);
  const expected = [
    ["/", "630"],
    ["/docs/", "350"],
    ["/pricing", "210"],
  ];
  for (const [i, [key, value]] of expected.entries()) {
    await expect(rows.nth(i).locator(".ledger-key")).toHaveText(key);
    await expect(rows.nth(i).locator(".ledger-value")).toHaveText(value);
  }
});

test("events: names, counts and rates of visitors", async ({ page }) => {
  await page.goto(SITE);
  const events = page.locator(".ledger-events");
  // The fixture has events and no goals, so the Conversions panel opens on Events.
  await expect(page.getByRole("tab", { name: "Events", exact: true })).toHaveAttribute("aria-selected", "true");
  const rows = events.locator(".ledger-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator(".ledger-key")).toHaveText("signup");
  await expect(rows.nth(0).locator(".ledger-value")).toHaveText(/^\d+$/);
  await expect(rows.nth(0).locator(".ledger-share").first()).toHaveAttribute("aria-label", /\d+% of visitors/);
  await expect(rows.nth(0).locator(".ledger-second")).toHaveText("120");
  await expect(rows.nth(0).locator(".ledger-second")).toHaveAttribute("aria-label", "120 times");
  await expect(events.locator(".ledger-colhead")).toHaveText("EventVisitorsRateTimes");
  await expect(rows.nth(1).locator(".ledger-key")).toHaveText("download");
  await expect(page.locator(".ledger-rejected-note")).toContainText(
    "7 page views were not counted: too many came at once.",
  );
});

for (const width of [360, 1280]) {
  test(`panels fit the width at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(SITE);
    const view = page.viewportSize()!;
    // The report, not the frame before it.
    await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
    for (const selector of [
      ".ledger-section--sources",
      ".ledger-section--pages",
      ".ledger-section--locations",
      ".ledger-section--devices",
      ".ledger-events",
    ]) {
      const box = await page.locator(selector).boundingBox();
      expect(box, selector).not.toBeNull();
      expect(box!.x, selector).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, selector).toBeLessThanOrEqual(view.width);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("the lists have column heads", async ({ page }) => {
  await page.goto(SITE);
  const pages = page.locator(".ledger-section--pages");
  await expect(pages.locator(".ledger-colhead").first()).toContainText("Page");
  await expect(pages.locator(".ledger-colhead").first()).toContainText("Share");
});

test("at 390 px the panels are one column, and a long tab list is one menu button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(SITE);
  // The report, not the frame before it.
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  const boxes = [];
  for (const name of ["sources", "pages", "locations", "devices"]) {
    boxes.push(await page.locator(`.ledger-section--${name}`).boundingBox());
  }
  for (const [n, box] of boxes.entries()) {
    expect(box!.x).toBe(boxes[0]!.x);
    expect(box!.width).toBe(boxes[0]!.width);
    if (n > 0) expect(box!.y).toBeGreaterThan(boxes[n - 1]!.y + boxes[n - 1]!.height);
  }
  for (const name of ["sources", "pages"]) {
    const section = page.locator(`.ledger-section--${name}`);
    await expect(section.getByRole("tablist")).toBeHidden();
    await expect(section.locator(".ledger-tabbtn")).toBeVisible();
  }
  for (const name of ["locations", "devices"]) {
    const section = page.locator(`.ledger-section--${name}`);
    await expect(section.locator(".ledger-tabbtn")).toBeHidden();
    for (const tab of await section.getByRole("tab").all()) {
      const box = await tab.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("at 1440 px the four panels form a grid of two equal columns", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(SITE);
  await expect(page.locator(".ledger-section--locations .ledger-row").first()).toBeVisible();
  const order = await page
    .locator(".ledger-grid .panel")
    .evaluateAll((els) => els.map((el) => el.querySelector(".panel-title")?.textContent));
  expect(order).toEqual(["Sources", "Pages", "Locations", "Devices"]);
  const box = (name: string) =>
    page.locator(`.ledger-section--${name}`).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: (el as HTMLElement).offsetHeight,
        border: style.borderTopWidth,
        radius: style.borderTopLeftRadius,
      };
    });
  const [sources, pages, locations, devices] = await Promise.all(["sources", "pages", "locations", "devices"].map(box));
  expect(pages.y).toBe(sources.y);
  expect(devices.y).toBe(locations.y);
  expect(locations.y).toBeGreaterThan(sources.y + sources.height);
  expect(pages.x - (sources.x + sources.width)).toBe(24);
  expect(pages.width).toBe(sources.width);
  expect(pages.height).toBe(sources.height);
  expect(devices.height).toBe(locations.height);
  for (const panel of [sources, pages, locations, devices]) {
    expect(panel.border).toBe("1px");
    expect(panel.radius).toBe("12px");
  }
});

test("tabs move with the arrow keys", async ({ page }) => {
  await page.goto(SITE);
  const tabs = page.locator(".ledger-section--sources").getByRole("tab");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
});

test("the value and share heads line up with their values in each Devices tab", async ({ page }) => {
  await page.goto(SITE);
  const section = page.locator(".ledger-section--devices");
  for (const [title, name] of [
    ["Browsers", "browsers"],
    ["Systems", "systems"],
    ["Screens", "screens"],
  ]) {
    await section.getByRole("tab", { name: title, exact: true }).click();
    const panel = page.locator(`#ledger-panel-${name}`);
    for (const [n, cell] of [
      [1, ".ledger-value"],
      [2, ".ledger-share"],
    ] as const) {
      const h = await panel.locator(".ledger-colhead > span").nth(n).boundingBox();
      const v = await panel.locator(`.ledger-row ${cell}`).first().boundingBox();
      expect(h).not.toBeNull();
      expect(v).not.toBeNull();
      expect(Math.abs(h!.x + h!.width - (v!.x + v!.width)), `${name} ${cell}`).toBeLessThanOrEqual(1);
    }
  }
});

test("Devices is one panel with three tabs and no Screens bar", async ({ page }) => {
  await page.goto(SITE);
  const section = page.locator(".ledger-section--devices");
  await expect(section.getByRole("tab")).toHaveText(["Browsers", "Systems", "Screens"]);
  await expect(page.locator(".ledger-split")).toHaveCount(0);
  await section.getByRole("tab", { name: "Screens", exact: true }).click();
  await expect(page.locator("#ledger-panel-screens .ledger-key")).toHaveText(["Desktop", "Mobile", "Tablet"]);
  await page.locator("#ledger-panel-screens").getByRole("button", { name: "Mobile", exact: true }).click();
  await expect(page).toHaveURL(/f\.device=Mobile/);
});

test("first-load tile row and plot keep the same height after data loads", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-hold-stats", "1"));
  await page.goto(SITE);
  await expect(page.locator(".dash-frame .metric-tile")).toHaveCount(6);
  const frameTiles = await page.locator(".dash-frame .metric-row").boundingBox();
  const framePlot = await page.locator(".dash-frame .plot-chart").boundingBox();
  expect(frameTiles).not.toBeNull();
  expect(framePlot).not.toBeNull();

  await page.addInitScript(() => localStorage.removeItem("e2e-hold-stats"));
  await page.evaluate(() => localStorage.removeItem("e2e-hold-stats"));
  await page.reload();
  await expect(page.locator("#metrics .metric-btn")).toHaveCount(6);
  const loadedTiles = await page.locator("#metrics").boundingBox();
  const loadedPlot = await page.locator("#plot").boundingBox();
  expect(loadedTiles).not.toBeNull();
  expect(loadedPlot).not.toBeNull();
  expect(Math.abs(frameTiles!.height - loadedTiles!.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(framePlot!.height - loadedPlot!.height)).toBeLessThanOrEqual(2);
});

test("an empty filtered list says why and offers a button to clear filters", async ({ page }) => {
  await page.goto(`${SITE}&f.path=/no-such-page`);
  const panel = page.locator("#ledger-panel-top-pages");
  await expect(panel.locator(".ledger-empty")).toContainText("The page of these visitors is not known.");
  const clear = panel.getByRole("button", { name: "Clear the filters" });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(page).not.toHaveURL(/f\.path=/);
  await expect(panel.locator(".ledger-row").first().locator(".ledger-key")).toHaveText("/");
});

test("an empty unfiltered list shows the empty text and no clear button", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-empty-stats", "1"));
  await page.goto(SITE);
  const panel = page.locator("#ledger-panel-top-pages");
  // The range has visitors, so no panel says that it has none.
  await expect(panel.locator(".ledger-empty")).toHaveText("The page of these visitors is not known.");
  await expect(page.locator("#ledger-panel-countries")).toHaveText("The country of these visitors is not known.");
  await expect(page.getByText("No visitors in this period.")).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Clear the filters" })).toHaveCount(0);

  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "0"));
  await page.goto(`${SITE}&range=yesterday`);
  await expect(panel.locator(".ledger-empty")).toHaveText("No visitors in this period.");
});

test("a row has a filled bar behind its name", async ({ page }) => {
  await page.goto(SITE);
  const rows = page.locator("#ledger-panel-top-pages .ledger-row");
  await expect(rows).toHaveCount(3);
  const bar = rows.first().locator(".ledger-bar");
  const wash = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.background = "var(--dash-data-wash)";
    document.querySelector(".dash")!.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  await expect(bar).toHaveCSS("height", "28px");
  await expect(bar).toHaveCSS("background-color", wash);
  // The largest row fills the name column. The bar does not reach under the numbers.
  const key = await rows.first().locator(".ledger-key").boundingBox();
  const box = await bar.boundingBox();
  expect(Math.abs(box!.x - key!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.width - key!.width)).toBeLessThanOrEqual(1);
  const smaller = await rows.nth(1).locator(".ledger-bar").boundingBox();
  expect(smaller!.width).toBeLessThan(box!.width);
});

test("a click on the number of a row adds the filter of that row", async ({ page }) => {
  await page.goto(SITE);
  const row = page.locator("#ledger-panel-top-pages .ledger-row").nth(1);
  // Keep the row clear of the sticky control bar.
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  // The button of the row lies over the number, so click the point and not the element.
  const box = await row.locator(".ledger-value").boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page).toHaveURL(/f\.path=(%2F|\/)docs/);
});

test("Tab reaches each row one time", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("tab", { name: "Referrers", exact: true }).click();
  const picks = page.locator("#ledger-panel-referrers .ledger-pick");
  await expect(picks).toHaveCount(3);
  await picks.first().focus();
  for (const n of [1, 2]) {
    await page.keyboard.press("Tab");
    await expect(picks.nth(n)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.locator("#ledger-panel-referrers :focus")).toHaveCount(0);
});

test("a viewer does not see the line about page views that were not counted", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-viewer", "landing"));
  await page.goto(SITE);
  await expect(page.locator(".ledger-events .ledger-row")).toHaveCount(2);
  await expect(page.locator(".ledger-rejected-note")).toHaveCount(0);
});

test("a short bar has the corners of a long one", async ({ page }) => {
  const row = (key: string, n: number) => ({ key, views: n, sessions: n, visitors: n });
  await page.addInitScript(
    (rows) => localStorage.setItem("e2e-countries", JSON.stringify(rows)),
    // The IP rows cover most of the visitors, so the list shows them.
    [row("FR", 1500), row("DE", 1)],
  );
  await page.goto(SITE);
  const bars = page.getByRole("tabpanel", { name: "Countries", exact: true }).locator(".ledger-bar");
  await expect(bars).toHaveCount(2);
  const radii = await bars.evaluateAll((els) => els.map((el) => getComputedStyle(el).borderRadius));
  expect(radii).toEqual(["6px", "6px"]);
  expect((await bars.last().boundingBox())!.width).toBeGreaterThanOrEqual(12);
});

test("a site with no data: the whole script tag shows, and Copy gives it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("e2e-no-data", "1"));
  await page.goto(SITE);
  const waiting = page.locator("[data-waiting]");
  const snippet = waiting.locator("[data-snippet]");
  await expect(snippet).toHaveText(/^<script defer src=.*><\/script>$/);
  expect(await waiting.locator("pre").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await waiting.getByRole("button", { name: "Copy" }).click();
  await expect(waiting.getByRole("button")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await snippet.innerText());
});
