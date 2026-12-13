import type { Page } from "@playwright/test";
import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const NOW = new Date("2026-12-06T15:00:40Z");

test("the metric row selects all six chart metrics", async ({ page }) => {
  await page.goto(SITE);
  const row = page.getByRole("group", { name: "Metrics" });
  await expect(row.locator(".sparkline")).toHaveCount(0);

  for (const [id, label] of [
    ["visitors", "Visitors"],
    ["views", "Page views"],
    ["sessions", "Sessions"],
    ["views-per-session", "Views per session"],
    ["bounce-rate", "Bounce rate"],
    ["visit-duration", "Visit duration"],
  ]) {
    const button = row.getByRole("button", { name: new RegExp(`^${label} `) });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button).toBeFocused();
    await expect(row.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(page.getByRole("img", { name: new RegExp(`^${label} for each day`) })).toBeVisible();
    if (id !== "visitors") await expect(page).toHaveURL(new RegExp(`metric=${id}`));
  }
});

test("pointer and keyboard scrubbing show a day's metrics", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const row = page.getByRole("group", { name: "Metrics" });
  const visitors = row.getByRole("button", { name: /^Visitors / });
  const total = await visitors.locator(".metric-num").textContent();
  const plot = page.locator("#plot");
  const series = plot.getByRole("img");
  await series.scrollIntoViewIfNeeded();
  const box = await series.boundingBox();
  if (!box) throw new Error("Chart has no bounds");
  await page.mouse.move(box.x + box.width / 14, box.y + box.height / 2);
  await expect(page.locator("#say .say-day")).toHaveText("Monday, Nov 30");
  await expect(visitors.locator(".metric-num")).toHaveText("67");
  await expect(row.locator(".metric-change:not(.is-held)")).toHaveCount(0);
  await expect(visitors.locator(".metric-change.is-held .metric-change-from")).toHaveText("from 408");
  await expect(visitors.locator(".metric-change-from")).toBeHidden();
  await expect(page.locator("#spike")).toContainText("Top source: news.example · Top page: /");
  await expect(page.locator("#spike")).toHaveClass(/visually-hidden/);
  const tip = plot.locator(".plot-tip");
  await expect(tip).toContainText("Monday, Nov 30");
  await expect(tip.locator(".plot-tip-row", { hasText: "Top source" })).toContainText("news.example");
  await expect(tip.locator(".plot-tip-row", { hasText: "Top page" })).toContainText("/");
  await expect(plot.locator(".plot-band")).toHaveCount(1);

  await plot.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#say .say-day")).toHaveText("Tuesday, Dec 1");
  await expect(page.locator("#plot + [aria-live]")).toContainText("Tuesday, Dec 1:");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#say .say-day")).toHaveText("Monday, Nov 30");
  await page.keyboard.press("Escape");
  await expect(visitors.locator(".metric-num")).toHaveText(total ?? "");
  await expect(row.locator(".metric-change")).toHaveCount(6);
  await expect(page.locator("#spike")).toBeEmpty();
  await expect(plot.locator(".plot-tip")).toHaveCount(0);
  await expect(plot.locator(".plot-band")).toHaveCount(0);
  await expect(page.locator("#say")).toContainText("last 7 days");
});

test("drag across days to zoom and return to the last 30 days", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(SITE);
  const legend = page.locator("#plot-legend");
  await expect(legend.getByText("Drag across days to zoom")).toBeVisible();
  const plot = page.locator("#plot");
  const chart = plot.getByRole("img", { name: /^Visitors for each day.*Drag to zoom\.$/ });
  await chart.scrollIntoViewIfNeeded();
  const bars = chart.locator("path.plot-bar:not(.plot-bar--prev)");
  await expect(bars).toHaveCount(30);
  const start = await bars.nth(13).boundingBox();
  const end = await bars.nth(17).boundingBox();
  if (!start || !end) throw new Error("Chart bars have no bounds");
  const drag = async () => {
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 5 });
  };

  await drag();
  const brush = plot.locator(".plot-brush");
  const tip = plot.locator(".plot-tip--brush");
  await expect(brush).toBeVisible();
  await expect(plot.locator(".plot-band")).toHaveCount(0);
  await expect(tip.locator(".plot-tip-date")).toHaveText("Nov 20 to Nov 24");
  await expect(tip.locator(".plot-tip-val b")).toHaveText("288");
  await expect(tip).toContainText("visitors in 5 days");
  await expect(tip.getByText("Release to zoom")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(brush).toHaveCount(0);
  await page.mouse.up();
  const period = page.getByRole("group", { name: "Period" }).getByRole("button", { name: "Last 30 days" });
  await expect(period).toHaveAttribute("aria-pressed", "true");

  await drag();
  await page.mouse.up();
  await expect(page).toHaveURL(/range=custom&from=2026-11-20&to=2026-11-24/);
  await expect(page.locator("#axis .plot-axis-label")).toHaveText(["Nov 20", "Nov 21", "Nov 22", "Nov 23", "Nov 24"]);
  const back = legend.getByRole("button", { name: "Back to 30 days" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(period).toHaveAttribute("aria-pressed", "true");
  await expect(back).toHaveCount(0);
});

test("Last 7 days compares all tiles and draws the previous period by default", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const changes = page.locator("#metrics .metric-change");
  await expect(changes).toHaveCount(6);
  for (const change of await changes.all()) {
    await expect(change.getByRole("img")).toHaveAccessibleName(/^(Up|Down|Same) /);
    await expect(change.locator(".metric-change-from")).toBeVisible();
  }
  await expect(changes.locator(".metric-change-from")).toHaveText([
    "from 408",
    "from 680",
    "from 476",
    "from 1.4",
    "from 29%",
    "from 1m 25s",
  ]);

  await expect(page.locator("path.plot-bar--prev").first()).toBeVisible();
  await expect(page.locator("#plot [role=img]")).toHaveAccessibleName(/show the previous period\. Drag to zoom\.$/);
  await expect(page.locator("#plot-legend")).toContainText("Period before");
});

test("the comparison menu shows dates, updates the legend, and supports X", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const trigger = page.locator(".bar .cmp-btn");
  const menu = page.getByRole("menu", { name: "Compare with" });
  const legend = page.locator("#plot-legend");
  const bars = page.locator("path.plot-bar--prev");
  await expect(trigger).toHaveText("vs previous period");
  await expect(legend).toContainText("Period before");
  await trigger.click();
  await expect(menu.getByText("Compare 7 days with")).toBeVisible();
  const rows = menu.getByRole("menuitemradio");
  await expect(rows).toHaveText([
    "Off",
    "Previous periodNov 23 – Nov 29",
    "Same period last yearDec 1, 2025 – Dec 7, 2025",
    "Custom period…",
  ]);
  await expect(rows.nth(1)).toHaveAttribute("aria-checked", "true");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/compare=year$/);
  await expect(trigger).toHaveText("vs last year");
  await expect(legend).toContainText("Last year");

  await page.keyboard.press("x");
  await expect(page).toHaveURL(/compare=off$/);
  await expect(trigger).toHaveText("No comparison");
  await expect(bars).toHaveCount(0);
  await expect(legend).not.toContainText(/Last year|Period before/);
  await expect(page.locator(".metric-change")).toHaveCount(0);
  await expect(page.locator("#change")).toHaveText(/^The best day was/);

  await page.keyboard.press("x");
  await expect(page).not.toHaveURL(/compare=/);
  await expect(legend).toContainText("Period before");
  await trigger.click();
  await menu.getByRole("menuitemradio", { name: "Off" }).click();
  await expect(trigger).toHaveText("No comparison");

  await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "Last 12 months" }).click();
  await expect(trigger).toHaveText("No comparison");
  await trigger.click();
  await expect(menu.getByText("No earlier data")).toHaveCount(2);
});

test("a custom comparison uses the picked dates in the legend, trigger, and URL", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const trigger = page.locator(".bar .cmp-btn");
  const legend = page.locator("#plot-legend");
  const custom = page.getByRole("menuitemradio", { name: /^Custom period…/ });
  await expect(legend).toContainText("Period before");
  await trigger.click();
  await custom.click();

  const dialog = page.getByRole("dialog", { name: "Compare with" });
  await expect(dialog.getByLabel("From")).toHaveValue("2026-11-23");
  await expect(dialog.getByLabel("To")).toHaveValue("2026-11-29");
  await dialog.getByLabel("From").fill("2026-09-13");
  await dialog.getByLabel("To").fill("2026-10-12");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/range=7d.*&compare=2026-09-13\.\.2026-10-12$/);
  await expect(legend).toContainText("Sep 13 – Oct 12");
  await expect(trigger).toHaveText("vs Sep 13 – Oct 12");

  await trigger.click();
  await expect(custom).toHaveAttribute("aria-checked", "true");
  await expect(custom).toContainText("Sep 13 – Oct 12");
  await page.keyboard.press("Escape");
  await page.keyboard.press("x");
  await expect(page).toHaveURL(/compare=off$/);
  await expect(trigger).toHaveText("No comparison");
  await page.keyboard.press("x");
  await expect(trigger).toHaveText("vs previous period");
});

test("bars are paths, the last day is partial, and scrubbing keeps the other bars at full ink", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d`);
  const plot = page.locator("#plot");
  await expect(plot.locator("rect.plot-bar")).toHaveCount(0);
  await expect(plot.locator("path.plot-bar").first()).toBeVisible();
  const last = plot.locator("path.plot-bar").last();
  await expect(last).toHaveClass(/plot-bar--partial/);
  await expect(plot.locator("path.plot-bar--partial")).toHaveCount(1);
  await expect(page.locator("#plot-legend")).toContainText("Today so far");

  await plot.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(plot.locator("path.plot-bar--on")).toHaveCount(1);
  await expect(plot).not.toHaveClass(/plot-chart--scrub/);
});

test("Realtime draws one bar per minute", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=realtime`);
  const plot = page.locator("#plot");
  await expect(plot.locator("path.plot-bar").first()).toBeVisible();
  await expect(plot.locator(".plot-line")).toHaveCount(0);
  await expect(page.locator("#plot-legend")).toHaveCount(0);
});

test.describe("hourly chart", () => {
  test("the hourly range can switch from the site zone to UTC", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(SITE);
    await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "Today" }).click();
    const toggle = page.getByRole("checkbox", { name: "Hours in UTC" });
    await expect(toggle).not.toBeChecked();
    await expect(page.locator("#zone-note")).toHaveText("Hours and days are in UTC.");
    await expect(page.locator("#axis")).toContainText("00:00");
    await expect(page.getByRole("img", { name: /^Visitors for each hour \(UTC\)/ })).toBeVisible();

    await toggle.check();
    await expect(page).toHaveURL(/range=today&.*tz=utc/);
    await expect(page.locator("#zone-note")).toHaveText("Hours are in UTC. Days are in UTC.");
    await expect(page.locator("#axis")).toContainText("00:00");

    await toggle.uncheck();
    await expect(page).not.toHaveURL(/tz=utc/);
    await expect(page.locator("#zone-note")).toHaveText("Hours and days are in UTC.");
  });
});

test("Realtime refresh keeps the selected minute", async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto(`${SITE}&range=realtime`);
  await expect(page.locator("#chart-title")).toBeVisible();
  const plot = page.locator("#plot");
  await expect(plot.getByRole("img", { name: /^Page views for each minute/ })).toBeVisible();
  await plot.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#say")).toContainText("at 15:00 UTC");
  await expect(plot.locator("path.plot-bar")).not.toHaveCount(0);
  const marker = plot.locator("path.plot-bar--on");
  const initialX = await marker.getAttribute("d");
  await page.clock.fastForward(30_000);
  // The new minute shifts the selected one left within the moving window.
  await expect(marker).not.toHaveAttribute("d", initialX ?? "");
  await expect(page.locator("#say")).toContainText("at 15:00 UTC");
});

test("Realtime labels the time windows and its tiles are plain", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=realtime&metric=visitors`);
  const title = page.getByText("Page views per minute, last 30 minutes", { exact: true });
  await expect(title).toBeVisible();
  const labels = page.getByText("Today (UTC)", { exact: true });
  await expect(labels).toHaveCount(2);
  const metrics = page.locator("#metrics");
  const metricsBox = await metrics.boundingBox();
  const lists = await page.locator(".ledger-cols").boundingBox();
  const first = await labels.nth(0).boundingBox();
  const second = await labels.nth(1).boundingBox();
  expect(first && metricsBox && first.y + first.height <= metricsBox.y + 1).toBe(true);
  expect(second && lists && second.y + second.height <= lists.y + 1).toBe(true);
  await expect(page.getByText("whatever metric is chosen above")).toHaveCount(0);
  await expect(page.getByText("not only the last 30 minutes")).toHaveCount(0);
  await expect(metrics.locator("button")).toHaveCount(0);
  await expect(metrics.locator("[aria-pressed]")).toHaveCount(0);
  await expect(metrics.locator(".sparkline")).toHaveCount(0);
  await expect(metrics.locator(".metric-change")).toHaveCount(0);
  await expect(page.locator(".cmp-btn")).toHaveCount(0);
  await expect(page.locator(".plot-bar--prev")).toHaveCount(0);
  await metrics.getByText("Page views", { exact: true }).click();
  await expect(page).toHaveURL(/metric=visitors/);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#metrics"))).toBe(false);
  }
});

test("Last 30 days keeps selectable tiles and no Realtime labels", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d`);
  const metrics = page.locator("#metrics");
  await expect(metrics.getByRole("button")).toHaveCount(6);
  await expect(metrics.locator('[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.getByText("Today (UTC)", { exact: true })).toHaveCount(0);
  await expect(page.locator("#chart-title")).toHaveCount(0);
});

test("notes add a marker, can be edited, and link to the note's days", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&canister=rrkah-fqaaa-aaaaa-aaaaq-cai`);
  const notes = page.locator("#notes");
  await expect(notes).toBeVisible();

  // Notes sits beside Events in .ledger-pair at 1440 px.
  const pair = page.locator(".ledger-pair");
  await expect(pair.locator("#notes")).toBeVisible();
  await expect(pair.locator(".ledger-events")).toBeVisible();
  const eventsWide = await pair.locator(".ledger-events").boundingBox();
  const notesWide = await notes.boundingBox();
  if (!eventsWide || !notesWide) throw new Error("Pair sections have no bounds");
  expect(notesWide.x).toBeGreaterThanOrEqual(eventsWide.x + eventsWide.width);
  expect(Math.abs(notesWide.y - eventsWide.y)).toBeLessThanOrEqual(4);

  // (a) Add a note for today with "New note for today" and "Add".
  const todayInput = notes.getByRole("textbox", { name: "New note for today" });
  await todayInput.fill("Today check");
  // Pressing n inside a text input types into the input and does not open the day field.
  await todayInput.press("n");
  await expect(todayInput).toHaveValue("Today checkn");
  await expect(notes.locator(".notes-day")).toHaveCount(0);
  await todayInput.fill("Today launch");
  await notes.getByRole("button", { name: "Add", exact: true }).click();
  await expect(todayInput).toHaveValue("");
  await expect(notes.locator(".notes-row")).toHaveCount(1);
  await expect(notes.locator(".notes-row").first()).toContainText("Dec 6");
  await expect(notes.locator(".notes-row").first()).toContainText("Today launch");
  const todayMarker = page.getByRole("button", { name: "Note on Dec 6: Today launch" });
  await expect(todayMarker).toBeVisible();

  // (b) Read a day with ArrowLeft and press n.
  const plot = page.locator("#plot");
  await plot.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("n");
  const dayField = notes.getByRole("textbox", { name: "Note for Dec 3" });
  await expect(dayField).toBeFocused();
  await dayField.fill("Version 2 launch");
  await dayField.press("Enter");
  const marker = page.getByRole("button", { name: "Note on Dec 3: Version 2 launch" });
  await expect(marker).toBeVisible();

  // (c) "Edit note of …" opens the field filled with the text; edit, check tooltip/popover, then clear to delete.
  await notes.getByRole("button", { name: "Edit note of Dec 3, 2026" }).click();
  await expect(dayField).toBeFocused();
  await expect(dayField).toHaveValue("Version 2 launch");
  await dayField.fill("Version 2 shipped");
  await dayField.press("Enter");

  const updated = page.getByRole("button", { name: "Note on Dec 3: Version 2 shipped" });
  await expect(updated).toBeVisible();
  await plot.scrollIntoViewIfNeeded();
  const marks = await updated.boundingBox();
  const area = await plot.getByRole("img").boundingBox();
  if (!marks || !area) throw new Error("Chart has no bounds");
  await page.mouse.move(marks.x + marks.width / 2, area.y + area.height - 4);
  await expect(page.locator("#plot .plot-tip .plot-tip-note")).toHaveText("Note: Version 2 shipped");
  await updated.hover();
  const pop = page.getByRole("group", { name: "Note", exact: true });
  await expect(pop).toContainText("Version 2 shipped");
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();

  await updated.focus();
  const popLink = pop.getByRole("link", { name: "Show 7 days before and after" });
  await expect(popLink).toHaveAttribute("href", /canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=note&day=\d+/);
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();

  // Clear Dec 3 note to delete it.
  await notes.getByRole("button", { name: "Edit note of Dec 3, 2026" }).click();
  await expect(dayField).toHaveValue("Version 2 shipped");
  await dayField.fill("");
  await dayField.press("Enter");
  await expect(updated).toHaveCount(0);
  await expect(notes.locator(".notes-row")).toHaveCount(1);

  // At 390 px Notes sits below Events in .ledger-pair.
  await page.setViewportSize({ width: 390, height: 844 });
  const eventsNarrow = await pair.locator(".ledger-events").boundingBox();
  const notesNarrow = await notes.boundingBox();
  if (!eventsNarrow || !notesNarrow) throw new Error("Narrow pair sections have no bounds");
  expect(notesNarrow.y).toBeGreaterThanOrEqual(eventsNarrow.y + eventsNarrow.height);

  // (d) The "7 days around" link navigates to range=note&day=.
  const aroundLink = notes.getByRole("link", { name: "Show 7 days around Dec 6, 2026" });
  await expect(aroundLink).toHaveText("7 days around");
  await expect(aroundLink).toHaveAttribute("href", /canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=note&day=\d+/);
  await aroundLink.click();
  await expect(page).toHaveURL(/range=note&day=\d+/);
  await expect(page.locator(".cmp-btn")).toHaveCount(0);
  await expect(todayMarker).toBeVisible();
});

test("the chart stays in place while the pointer reads a day", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const series = page.locator("#plot").getByRole("img");
  await series.scrollIntoViewIfNeeded();
  const before = await series.boundingBox();
  if (!before) throw new Error("Chart has no bounds");
  await page.mouse.move(before.x + before.width / 14, before.y + before.height / 2);
  await expect(page.locator("#say .say-day")).toHaveText("Monday, Nov 30");
  await expect(page.locator("#chart-foot #visitors-note")).toBeVisible();
  expect((await series.boundingBox())?.y).toBe(before.y);
});

test("the chart, axis, and metrics fit a 360 px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(SITE);
  const row = page.getByRole("group", { name: "Metrics" });
  const plot = page.getByRole("img", { name: /^Visitors for each day/ });
  for (const el of [row, plot, page.locator("#axis")]) {
    await expect(el).toBeVisible();
    const box = await el.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    expect(await el.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("at 390 px the tiles show three per row and keep the change visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);

  const tiles = page.locator("#metrics [data-metric]");
  await expect(tiles).toHaveCount(6);
  for (const tile of await tiles.all()) {
    await expect(tile.locator(".metric-change")).toBeVisible();
    const from = tile.locator(".metric-change-from");
    await expect(from).toHaveCount(1);
    await expect(from).toBeHidden();
  }

  const [a, b, c, d, e, f] = await tiles.evaluateAll((elements) =>
    elements.map((tile) => {
      const { x, y } = tile.getBoundingClientRect();
      return { x, y };
    }),
  );
  expect([b.y, c.y]).toEqual([a.y, a.y]);
  expect([e.y, f.y]).toEqual([d.y, d.y]);
  expect(d.y).toBeGreaterThan(a.y);
  expect([d.x, e.x, f.x]).toEqual([a.x, b.x, c.x]);
  expect(b.x).toBeGreaterThan(a.x);
  expect(c.x).toBeGreaterThan(b.x);
});

test.describe("switch row under the chart", () => {
  const VIEWPORTS = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ];

  async function expectCentered(page: Page, width: number, lines: string[][]) {
    const row = page.locator("#zone");
    await expect(row).toBeVisible();
    const bounds = await row.boundingBox();
    if (!bounds) throw new Error("Switch row has no bounds");
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);

    let previousLineBottom = bounds.y;
    for (const selectors of lines) {
      const boxes = await Promise.all(
        selectors.map(async (selector) => {
          const box = await row.locator(selector).boundingBox();
          if (!box) throw new Error(`${selector} has no bounds`);
          return box;
        }),
      );
      const center = boxes[0].y + boxes[0].height / 2;
      for (const box of boxes) {
        expect(box.y).toBeGreaterThanOrEqual(previousLineBottom);
        expect(Math.abs(box.y + box.height / 2 - center)).toBeLessThanOrEqual(1);
        expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
      }
      previousLineBottom = Math.max(...boxes.map((box) => box.y + box.height));
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  for (const viewport of VIEWPORTS) {
    test(`the comparison menu sits in the bar, the zone note in its own row at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=7d`);
      await expect(page.locator(".bar .cmp-btn")).toBeVisible();
      await expect(page.locator("#zone .cmp-btn")).toHaveCount(0);
      await expectCentered(page, viewport.width, [["#zone-note"]]);
    });

    test(`the hourly switch row stays aligned at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=today`);
      await expect(page.getByRole("checkbox", { name: "Hours in UTC" })).toBeVisible();
      await expect(page.locator(".bar .cmp-btn")).toBeVisible();
      await expectCentered(page, viewport.width, [["#zone-switch-label", "#zone-note"]]);
    });

    test(`the note fits without switches at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=12m`);
      await expect(page.locator("#zone-note")).toHaveText("Days are in UTC.");
      await expect(page.locator("#zone .switch")).toHaveCount(0);
      await expectCentered(page, viewport.width, [["#zone-note"]]);
    });
  }
});

test("with the previous period drawn the tip shows it and flips at the right edge", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const plot = page.locator("#plot");
  const series = plot.getByRole("img");
  await series.scrollIntoViewIfNeeded();
  const box = await series.boundingBox();
  if (!box) throw new Error("Chart has no bounds");
  const tip = plot.locator(".plot-tip");
  await page.mouse.move(box.x + box.width / 14, box.y + box.height / 2);
  await expect(tip.locator(".plot-tip-key")).toHaveCount(1);
  await expect(tip.locator(".plot-tip-row", { hasText: "Change" })).toContainText("%");

  // The last full day is the second to last slot: no room to the right.
  await page.mouse.move(box.x + (box.width * 5.5) / 7, box.y + box.height / 2);
  await expect(tip).toContainText("Saturday, Dec 5");
  const bar = await plot.locator("path.plot-bar--on").boundingBox();
  const tipBox = await tip.boundingBox();
  if (!bar || !tipBox) throw new Error("No bar or tip");
  expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(bar.x);
});

test("at 390 px the tip sits above the plot and inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const plot = page.locator("#plot");
  const series = plot.getByRole("img");
  await series.scrollIntoViewIfNeeded();
  const box = await series.boundingBox();
  if (!box) throw new Error("Chart has no bounds");
  await page.mouse.move(box.x + box.width / 14, box.y + box.height / 2);
  const tip = plot.locator(".plot-tip");
  await expect(tip).toBeVisible();
  const tipBox = await tip.boundingBox();
  if (!tipBox) throw new Error("No tip");
  expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(box.y);
  expect(tipBox.x).toBeGreaterThanOrEqual(0);
  expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(390);
});

test("a spike wears an ink ring and only the scrubbed bar takes the accent", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const plot = page.locator("#plot");
  // The stub data has no spike day: put the mark on the plot to read its style.
  await plot.locator("path.plot-bar").first().waitFor();
  const spike = plot.locator("circle.plot-bar--spike");
  await plot.locator("svg").evaluate((svg) => {
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("class", "plot-bar--spike");
    circle.setAttribute("r", "3.5");
    svg.append(circle);
  });
  const style = await spike.evaluate((el) => {
    const css = getComputedStyle(el);
    return { stroke: css.stroke, fill: css.fill };
  });
  const accent = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--dash-accent)";
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  expect(style.stroke).not.toBe(accent);
  expect(style.fill).not.toBe(accent);
  const ink = await spike.evaluate((el) => getComputedStyle(el).strokeWidth);
  expect(Number.parseFloat(ink)).toBeGreaterThan(1);

  await plot.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(plot.locator("path.plot-bar--on")).toHaveCount(1);
  await expect(plot.locator("circle.plot-bar--on")).toHaveCount(0);
});
