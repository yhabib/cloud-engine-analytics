import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const NOW = new Date("2026-12-06T15:00:40Z");

test("the metric row selects all six chart metrics", async ({ page }) => {
  await page.goto(SITE);
  const row = page.getByRole("group", { name: "Metrics" });
  await expect(row.locator(".sparkline")).toHaveCount(6);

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
  await expect(page.locator("#spike")).toContainText("Top source: news.example · Top page: /");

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
  await expect(page.locator("#say")).toContainText("last 7 days");
});

test("Last 7 days compares all tiles and can draw the previous period", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const changes = page.locator("#metrics .metric-change");
  await expect(changes).toHaveCount(6);
  for (const change of await changes.all()) await expect(change).toHaveAttribute("aria-label", /^(Up|Down|Same) /);

  const toggle = page.getByRole("checkbox", { name: "Compare with previous period" });
  const line = page.locator(".plot-line--previous");
  await expect(toggle).not.toBeChecked();
  await expect(line).toHaveCount(0);
  await toggle.check();
  await expect(line).toBeVisible();
  await expect(page.locator("#plot [role=img]")).toHaveAccessibleName(/A faint line shows the previous period\.$/);

  await page.getByRole("button", { name: "last 7 days" }).click();
  await page.getByRole("menuitemradio", { name: /^Last 30 days/ }).click();
  await expect(toggle).toBeChecked();
  await expect(line).toBeVisible();
  await toggle.uncheck();
  await expect(line).toHaveCount(0);
});

test.describe("hourly chart", () => {
  test("the hourly range can switch from the site zone to UTC", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(SITE);
    await page.getByRole("button", { name: "last 30 days" }).click();
    await page.getByRole("menuitemradio", { name: /^Today/ }).click();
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
  const marker = plot.locator("circle.plot-bar--on");
  const initialX = await marker.getAttribute("cx");
  await page.clock.fastForward(30_000);
  // The new minute shifts the selected one left within the moving window.
  await expect(marker).not.toHaveAttribute("cx", initialX ?? "");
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
  await expect(metrics.locator(".sparkline")).toHaveCount(5);
  await expect(metrics.locator(".metric-change")).toHaveCount(0);
  await expect(page.locator("#previous-switch")).toHaveCount(0);
  await expect(page.locator(".plot-line--previous")).toHaveCount(0);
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
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&canister=rrkah-fqaaa-aaaaa-aaaaq-cai`);
  const notes = page.locator("#notes");
  await notes.getByLabel("Date", { exact: true }).fill("2026-12-03");
  await notes.getByRole("textbox", { name: "Note", exact: true }).fill("Version 2 launch");
  await notes.getByRole("button", { name: "Save note" }).click();
  const marker = page.getByRole("button", { name: "Note on Dec 3: Version 2 launch" });
  await expect(marker).toBeVisible();

  await notes.getByRole("button", { name: "Edit note of Dec 3, 2026" }).click();
  const text = notes.getByRole("textbox", { name: "Note", exact: true });
  await expect(text).toBeFocused();
  await expect(text).toHaveValue("Version 2 launch");
  await text.fill("Version 2 shipped");
  await notes.getByRole("button", { name: "Save note" }).click();

  const updated = page.getByRole("button", { name: "Note on Dec 3: Version 2 shipped" });
  await updated.hover();
  const pop = page.getByRole("group", { name: "Note", exact: true });
  await expect(pop).toContainText("Version 2 shipped");
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();

  await updated.focus();
  const link = pop.getByRole("link", { name: "Show 7 days before and after" });
  await expect(link).toHaveAttribute("href", /canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=note&day=\d+/);
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/range=note&day=\d+/);
  await expect(updated).toBeVisible();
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
  await expect(page.locator("#visitors-note")).toHaveCount(0);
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

test.describe("switch row under the chart", () => {
  const VIEWPORTS = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ];

  // Each item's vertical center must match the other items on its own line.
  async function expectCentered(page: import("@playwright/test").Page, selectors: string[]) {
    const items: { top: number; center: number }[] = [];
    for (const selector of selectors) {
      const box = await page.locator(selector).boundingBox();
      if (!box) throw new Error(`${selector} has no bounds`);
      items.push({ top: box.y, center: box.y + box.height / 2 });
    }
    for (const a of items) {
      for (const b of items) {
        const sameLine = Math.abs(a.center - b.center) < Math.max(a.center - a.top, b.center - b.top);
        if (sameLine) expect(Math.abs(a.center - b.center)).toBeLessThanOrEqual(1);
      }
    }
    const row = await page.locator("#zone").boundingBox();
    const size = page.viewportSize();
    if (!row || !size) throw new Error("No bounds");
    expect(row.x + row.width).toBeLessThanOrEqual(size.width);
    await expect(page.locator("body")).not.toHaveJSProperty("scrollWidth", size.width + 1);
  }

  for (const viewport of VIEWPORTS) {
    test(`previous period switch and note share a center line at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=7d`);
      await expect(page.getByRole("checkbox", { name: "Compare with previous period" })).toBeVisible();
      await expect(page.locator("#previous-switch-label")).toHaveText("Compare with previous period");
      await expectCentered(page, ["#previous-switch-label", "#zone-note"]);
    });

    test(`both switches and the note share a center line at ${viewport.width}px on an hour range`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=today`);
      await expect(page.getByRole("checkbox", { name: "Hours in UTC" })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: "Compare with previous period" })).toBeVisible();
      await expectCentered(page, ["#zone-switch-label", "#previous-switch-label", "#zone-note"]);
    });
  }
});
