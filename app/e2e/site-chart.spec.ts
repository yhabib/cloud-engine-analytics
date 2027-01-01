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
  await expect(page.locator("#plot .plot-tip-date")).toHaveText("Monday, Nov 30");
  // The tiles keep the totals of the period: the tip carries the day.
  await expect(page.locator("#plot .plot-tip-val b")).toHaveText("67");
  await expect(visitors.locator(".metric-num")).toHaveText(total as string);
  await expect(visitors.locator(".metric-change [role=img]")).toHaveAttribute("title", "from 408");
  await expect(visitors.locator(".metric-change")).toBeVisible();
  await expect(page.locator("#spike")).toContainText("Top source: news.example · Top page: /");
  await expect(page.locator("#spike")).toHaveClass(/visually-hidden/);
  const tip = plot.locator(".plot-tip");
  await expect(tip).toContainText("Monday, Nov 30");
  await expect(tip.locator(".plot-tip-row", { hasText: "Top source" })).toContainText("news.example");
  await expect(tip.locator(".plot-tip-row", { hasText: "Top page" })).toContainText("/");
  await expect(plot.locator(".plot-guide")).toHaveCount(1);
  await expect(plot.locator(".plot-dot--on")).toHaveCount(1);

  await plot.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#plot .plot-tip-date")).toHaveText("Tuesday, Dec 1");
  await expect(page.locator("#plot + [aria-live]")).toContainText("Tuesday, Dec 1:");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#plot .plot-tip-date")).toHaveText("Monday, Nov 30");
  await page.keyboard.press("Escape");
  await expect(visitors.locator(".metric-num")).toHaveText(total ?? "");
  await expect(row.locator(".metric-change")).toHaveCount(6);
  await expect(page.locator("#spike")).toBeEmpty();
  await expect(plot.locator(".plot-tip")).toHaveCount(0);
  await expect(plot.locator(".plot-guide")).toHaveCount(0);
});

test("drag across days to zoom and return to the last 30 days", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(SITE);
  const legend = page.locator("#plot-legend");
  await expect(page.locator("#chart-info").getByText("Drag across days to zoom")).toBeHidden();
  await page.getByRole("button", { name: "About these numbers" }).click();
  await expect(page.locator("#chart-info").getByText("Drag across days to zoom")).toBeVisible();
  await page.keyboard.press("Escape");
  const plot = page.locator("#plot");
  const chart = plot.getByRole("img", { name: /^Visitors for each day.*Drag to zoom\.$/ });
  await chart.scrollIntoViewIfNeeded();
  await expect(chart.locator("path.plot-line:not(.plot-line--prev)").first()).toBeVisible();
  const area = await chart.boundingBox();
  if (!area) throw new Error("Chart has no bounds");
  // The middle of the slots of day 14 and day 18 of 30.
  const slotX = (i: number) => area.x + ((i + 0.5) / 30) * area.width;
  const drag = async () => {
    await page.mouse.move(slotX(13), area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(slotX(17), area.y + area.height / 2, { steps: 5 });
  };

  await drag();
  const brush = plot.locator(".plot-brush");
  const tip = plot.locator(".plot-tip--brush");
  await expect(brush).toBeVisible();
  await expect(plot.locator(".plot-guide")).toHaveCount(0);
  await expect(tip.locator(".plot-tip-date")).toHaveText("Nov 20 to Nov 24");
  await expect(tip.locator(".plot-tip-val b")).toHaveText("288");
  await expect(tip).toContainText("visitors in 5 days");
  await expect(tip.getByText("Release to zoom")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(brush).toHaveCount(0);
  await page.mouse.up();
  const period = page.getByRole("group", { name: "Period" }).getByRole("button", { name: "30 days" });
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
    await expect(change).toBeVisible();
  }
  // The value before is in the title, not in the visible line.
  expect(await changes.getByRole("img").evaluateAll((els) => els.map((el) => el.getAttribute("title")))).toEqual([
    "from 408",
    "from 680",
    "from 476",
    "from 1.4",
    "from 29%",
    "from 1m 25s",
  ]);
  await expect(page.locator("#metrics")).not.toContainText("from ");

  await expect(page.locator("path.plot-line--prev").first()).toBeVisible();
  await expect(page.locator("#plot [role=img]")).toHaveAccessibleName(/shows the previous period\. Drag to zoom\.$/);
  await expect(page.locator("#plot-legend")).toContainText("Period before");
});

test("the comparison menu shows dates, updates the legend, and supports X", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);
  const trigger = page.locator(".bar .cmp-btn");
  const menu = page.getByRole("menu", { name: "Compare with" });
  const legend = page.locator("#plot-legend");
  const bars = page.locator("path.plot-line--prev");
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
  // With the comparison off, the tiles have no line for the change.
  await expect(page.locator(".metric-change")).toHaveCount(0);
  await expect(page.locator(".metric-change [role=img]")).toHaveCount(0);
  await expect(page.locator("#change")).toHaveText(/^The best day was/);

  await page.keyboard.press("x");
  await expect(page).not.toHaveURL(/compare=/);
  await expect(legend).toContainText("Period before");
  await trigger.click();
  await menu.getByRole("menuitemradio", { name: "Off" }).click();
  await expect(trigger).toHaveText("No comparison");

  await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "12 months" }).click();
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

test("the chart is a line with an area, and the way to today is dotted", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d&compare=off`);
  const plot = page.locator("#plot");
  const line = plot.locator("path.plot-line:not(.plot-line--partial)");
  await expect(line).toHaveCount(1);
  await expect(line).toHaveCSS("stroke-width", "2px");
  await expect(line).toHaveCSS("fill", "none");
  // 29 full days are one line of straight segments.
  expect((await line.getAttribute("d"))?.match(/[ML]/g)).toHaveLength(29);
  await expect(plot.locator("path.plot-area")).toHaveCount(1);
  const partial = plot.locator("path.plot-line--partial");
  await expect(partial).toHaveCount(1);
  expect((await partial.getAttribute("d"))?.match(/[ML]/g)).toHaveLength(2);
  await expect(partial).not.toHaveCSS("stroke-dasharray", "none");
  // 30 points have no dots.
  await expect(plot.locator("circle.plot-dot")).toHaveCount(0);
  await expect(page.locator("#plot-legend")).toContainText("Today so far");

  await plot.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(plot.locator("circle.plot-dot--on")).toHaveCount(1);
  await expect(plot.locator(".plot-guide")).toHaveCount(1);
});

test("6 points or fewer show a dot on each point", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "4"));
  await page.goto(`${SITE}&range=30d&compare=off`);
  const plot = page.locator("#plot");
  // Day 4 ago to today: 5 points.
  await expect(plot.locator("circle.plot-dot")).toHaveCount(5);
  await expect(plot.locator("circle.plot-dot--partial")).toHaveCount(1);
  expect(
    (await plot.locator("path.plot-line:not(.plot-line--partial)").getAttribute("d"))?.match(/[ML]/g),
  ).toHaveLength(4);

  // One day of data is one dot and no line.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "0"));
  await page.goto(`${SITE}&range=30d&compare=off`);
  await expect(plot.locator("circle.plot-dot")).toHaveCount(1);
  await expect(plot.locator("path.plot-line")).toHaveCount(0);
  await expect(plot.locator("path.plot-area")).toHaveCount(0);
});

test("a short period marks each point of the period before", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=custom&from=2026-11-20&to=2026-11-24`);
  const plot = page.locator("#plot");
  await expect(plot.locator("path.plot-line--prev")).toHaveCount(1);
  await expect(plot.locator("circle.plot-dot--prev")).toHaveCount(5);
});

test("Realtime draws the minutes as one line", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=realtime`);
  const plot = page.locator("#plot");
  await expect(plot.locator("path.plot-line")).toHaveCount(1);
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
  await expect(page.locator("#plot .plot-tip-date")).toHaveText("15:00 UTC");
  await expect(plot.locator("path.plot-line")).not.toHaveCount(0);
  const marker = plot.locator("circle.plot-dot--on");
  const initialX = await marker.getAttribute("cx");
  await page.clock.fastForward(30_000);
  // The new minute shifts the selected one left within the moving window.
  await expect(marker).not.toHaveAttribute("cx", initialX ?? "");
  await expect(page.locator("#plot .plot-tip-date")).toHaveText("15:00 UTC");
});

test("Realtime labels the time windows and its tiles are plain", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=realtime&metric=visitors`);
  const title = page.getByText("Page views per minute, last 30 minutes", { exact: true });
  await expect(title).toBeVisible();
  // One label, under the first number, in the line that holds the change in each other range. The foot says that the
  // lists show today too.
  const label = page.getByText("Today (UTC)", { exact: true });
  await expect(label).toHaveCount(1);
  const metrics = page.locator("#metrics");
  await expect(metrics.locator(".metric-change").first()).toHaveText("Today (UTC)");
  await expect(metrics.locator(".metric-change").nth(1)).toHaveText("");
  await expect(page.locator("#change")).toHaveText(
    "The chart shows page views per minute. The tiles and the lists show today so far.",
  );
  await expect(page.getByText("whatever metric is chosen above")).toHaveCount(0);
  await expect(page.getByText("not only the last 30 minutes")).toHaveCount(0);
  await expect(metrics.locator("button")).toHaveCount(0);
  await expect(metrics.locator("[aria-pressed]")).toHaveCount(0);
  await expect(metrics.locator(".sparkline")).toHaveCount(0);
  await expect(metrics.locator(".metric-change [role=img]")).toHaveCount(0);
  await expect(page.locator(".cmp-btn")).toHaveCount(0);
  await expect(page.locator(".plot-line--prev")).toHaveCount(0);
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
  const notesTab = page.getByRole("tab", { name: "Notes", exact: true });
  await notesTab.click();
  await expect(notes).toBeVisible();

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

  // (b) Read a day with ArrowLeft and press n. The key selects the Notes tab again.
  await page.getByRole("tab", { name: "Events", exact: true }).click();
  await expect(notes).toBeHidden();
  const plot = page.locator("#plot");
  await plot.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("n");
  const dayField = notes.getByRole("textbox", { name: "Note for Dec 3" });
  await expect(notesTab).toHaveAttribute("aria-selected", "true");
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

  // Escape closes the note also when it comes before the next frame after the focus.
  await updated.blur();
  await updated.evaluate(async (el: HTMLElement) => {
    el.focus();
    await Promise.resolve();
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((done) => setTimeout(done, 300));
  });
  await expect(pop).toHaveCount(0);

  // Clear Dec 3 note to delete it.
  await notes.getByRole("button", { name: "Edit note of Dec 3, 2026" }).click();
  await expect(dayField).toHaveValue("Version 2 shipped");
  await dayField.fill("");
  await dayField.press("Enter");
  await expect(updated).toHaveCount(0);
  await expect(notes.locator(".notes-row")).toHaveCount(1);

  // At 390 px the tabs are one menu button, and the notes stay shown.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.locator(".ledger-section--conversions").getByRole("button", { name: "Notes", exact: true }),
  ).toBeVisible();
  await expect(notes).toBeVisible();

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
  await expect(page.locator("#plot .plot-tip-date")).toHaveText("Monday, Nov 30");
  await expect(page.locator("#chart-foot #visitors-note")).toHaveCount(1);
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
  // The room of the scroll bar is not part of the page.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(
    true,
  );
});

test("at 390 px the tiles show two per row and keep the change visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=7d`);

  const tiles = page.locator("#metrics [data-metric]");
  await expect(tiles).toHaveCount(6);
  for (const tile of await tiles.all()) await expect(tile.locator(".metric-change")).toBeVisible();

  const [a, b, c, d, e, f] = await tiles.evaluateAll((elements) =>
    elements.map((tile) => {
      const { x, y } = tile.getBoundingClientRect();
      return { x, y };
    }),
  );
  expect([b.y, d.y, f.y]).toEqual([a.y, c.y, e.y]);
  expect(c.y).toBeGreaterThan(a.y);
  expect(e.y).toBeGreaterThan(c.y);
  expect([c.x, e.x]).toEqual([a.x, a.x]);
  expect([d.x, f.x]).toEqual([b.x, b.x]);
  expect(b.x).toBeGreaterThan(a.x);
});

test("the tiles and the chart are one panel, and the selected tile has a line in the data colour", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d`);
  const panel = page.locator("#overview.panel");
  await expect(panel.locator("#metrics")).toBeVisible();
  await expect(panel.locator("#plot")).toBeVisible();
  await expect(panel.locator("#axis")).toBeVisible();
  const line = await page.locator('#metrics [aria-pressed="true"]').evaluate((tile) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--dash-data)";
    const data = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(tile, "::before");
    return { height: s.height, same: s.backgroundColor === data };
  });
  expect(line).toEqual({ height: "2px", same: true });

  // Without the comparison the tiles have label and number only.
  const with_ = (await page.locator("#metrics").boundingBox())?.height ?? 0;
  await page.keyboard.press("x");
  await expect(page).toHaveURL(/compare=off/);
  expect((await page.locator("#metrics").boundingBox())?.height).toBeLessThan(with_ - 20);
});

test("the fine print of the chart shows only after a press on the info button", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d`);
  const info = page.locator("#chart-info");
  await expect(page.locator("#change")).toContainText("The best day was");
  for (const id of ["#visitors-note", "[data-duration-note]", "#zone-note"])
    await expect(info.locator(id)).toBeHidden();
  await page.getByRole("button", { name: "About these numbers" }).click();
  for (const id of ["#visitors-note", "[data-duration-note]", "#zone-note"])
    await expect(info.locator(id)).toBeVisible();
  const box = await info.boundingBox();
  const view = page.viewportSize();
  expect(box && view && box.x >= 0 && box.x + box.width <= view.width).toBe(true);
  await page.keyboard.press("Escape");
  await expect(info.locator("#zone-note")).toBeHidden();
});

test.describe("foot of the overview panel", () => {
  const VIEWPORTS = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ];

  for (const viewport of VIEWPORTS) {
    test(`the comparison menu sits in the bar and the foot fits at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=7d`);
      await expect(page.locator(".bar .cmp-btn")).toBeVisible();
      await expect(page.locator(".overview-foot .cmp-btn")).toHaveCount(0);
      await expect(page.locator(".overview-foot")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    });

    test(`the hourly switch sits in the foot at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=today`);
      await expect(page.locator(".overview-foot").getByRole("checkbox", { name: "Hours in UTC" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    });

    test(`12 months has no switch at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(NOW);
      await page.goto(`${SITE}&range=12m`);
      await expect(page.locator("#zone-note")).toHaveText("Days are in UTC.");
      await expect(page.locator(".overview-foot .switch")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    });
  }
});

test("with no data in the period before, the foot says it one time and the tiles have no change", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=12m`);
  await expect(page.locator("#change")).toHaveText("No data in the period before.");
  await expect(page.locator("#metrics .metric-num").first()).not.toHaveText("–");
  await expect(page.locator("#metrics .metric-change [role=img]")).toHaveCount(0);
});

test("tiles with no change have label and number only, from the load on", async ({ page }) => {
  const heights = () =>
    page.locator("#metrics > *").evaluateAll((tiles) => tiles.map((el) => el.getBoundingClientRect().height));
  await page.goto(SITE);
  await expect(page.locator("#metrics .metric-change [role=img]").first()).toBeVisible();
  const lined = (await heights())[0];
  // The comparison is off at the load: the frame and the tiles have no line for the change.
  await page.goto(`${SITE}&compare=off`);
  await expect(page.locator("#metrics.metric-row--bare .metric-num").first()).toBeVisible();
  await expect(page.locator('#metrics .metric-change [role="img"]')).toHaveCount(0);
  const bare = await heights();
  expect(new Set(bare).size).toBe(1);
  expect(bare[0]).toBeLessThan(lined - 20);
  // A site with no data in the period before: the first load keeps the room of the frame, the next load has none.
  await page.evaluate(() => localStorage.setItem("e2e-first-day", "5"));
  await page.goto(SITE);
  await expect(page.locator("#change")).toHaveText(/^No data in the period before\./);
  await expect(page.locator("#metrics .metric-change [role=img]")).toHaveCount(0);
  expect((await heights())[0]).toBe(lined);
  // The page with compare=off kept its own shape, so only the shape of this address counts.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const kept = sessionStorage.getItem(`shape:${location.pathname}${location.search}`);
        return JSON.parse(kept ?? "null")?.d?.bare;
      }),
    )
    .toBe(true);
  await page.reload();
  await expect(page.locator("#change")).toHaveText(/^No data in the period before\./);
  await expect(page.locator("#metrics")).toHaveClass(/metric-row--bare/);
  expect((await heights())[0]).toBe(bare[0]);
});

test("the comparison gives and takes the line of the tiles at the click", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.locator("#metrics .metric-change [role=img]").first()).toBeVisible();
  await page.evaluate(() => localStorage.setItem("e2e-slow", "400"));
  await page.keyboard.press("x");
  await expect(page.locator("#metrics.is-stale.metric-row--bare")).toHaveCount(1);
  await expect(page.locator("#metrics:not(.is-stale).metric-row--bare")).toHaveCount(1);
  await page.keyboard.press("x");
  await expect(page.locator("#metrics.is-stale:not(.metric-row--bare)")).toHaveCount(1);
  await expect(page.locator("#metrics .metric-change [role=img]").first()).toBeVisible();
});

test("12 months: a month before the first stored day is a gap, and one month is one dot", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW);
  // NOW is Dec 6: 200 days ago is in May, so 8 of the 13 months have data.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "200"));
  await page.goto(`${SITE}&range=12m`);
  const plot = page.locator("#plot");
  await expect(plot.locator(".plot-void-label")).toHaveText("No data before May 20");
  await expect(page.locator("#axis .plot-axis-label")).toHaveCount(13);
  expect(
    (await plot.locator("path.plot-line:not(.plot-line--partial)").getAttribute("d"))?.match(/[ML]/g),
  ).toHaveLength(7);
  await expect(page.locator("#data-since")).toHaveCount(0);
});

test("data that fills less than half of the range: the chart starts at the first stored day", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW);
  // 40 days ago is in October: 3 of the 13 months have data.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "40"));
  await page.goto(`${SITE}&range=12m`);
  const plot = page.locator("#plot");
  const labels = page.locator("#axis .plot-axis-label");
  await expect(page.locator("#data-since")).toHaveText("Data since Oct 27");
  await expect(labels).toHaveText(["Oct", "Nov", "This month"]);
  await expect(plot.locator(".plot-void-label")).toHaveCount(0);
  await expect(plot.locator("circle.plot-dot")).toHaveCount(3);

  // 30 days with 5 days of data: 5 points, and the first label is the first stored day.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "4"));
  await page.goto(`${SITE}&range=30d`);
  await expect(page.locator("#data-since")).toHaveText("Data since Dec 2");
  await expect(labels).toHaveText(["Dec 2", "Today"]);
  await expect(plot.locator("circle.plot-dot")).toHaveCount(5);
  // A hover reads the day under the pointer of the shorter chart.
  const box = await plot.locator("svg").boundingBox();
  if (!box) throw new Error("Chart has no bounds");
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2);
  await expect(plot.locator(".plot-tip-date")).toHaveText("Wednesday, Dec 2");

  // 12 months with data in one month only show that month by day.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "3"));
  await page.goto(`${SITE}&range=12m`);
  await expect(page.locator("#data-since")).toHaveText("Data since Dec 3");
  await expect(labels).toHaveText(["Dec 3", "Today"]);
  await expect(plot.locator("circle.plot-dot")).toHaveCount(4);
  await expect(page.locator("#plot-legend")).toContainText("Today so far");
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2);
  await expect(plot.locator(".plot-tip-date")).toHaveText("Thursday, Dec 3");
  await page.mouse.move(0, 0);

  // One day of data is one dot, and its label is below it.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "0"));
  await page.goto(`${SITE}&range=12m`);
  await expect(plot.locator("circle.plot-dot")).toHaveCount(1);
  await expect(plot.locator("path.plot-line")).toHaveCount(0);
  await expect(labels).toHaveText(["Today"]);
  const dot = await plot.locator("circle.plot-dot").boundingBox();
  const label = await labels.boundingBox();
  if (!dot || !label) throw new Error("The dot or its label has no bounds");
  expect(Math.abs(dot.x + dot.width / 2 - (label.x + label.width / 2))).toBeLessThan(2);

  // 30 days with 17 days of data keep the whole range and the gap.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "16"));
  await page.goto(`${SITE}&range=30d`);
  await expect(page.locator("#data-since")).toHaveCount(0);
  await expect(plot.locator(".plot-void-label")).toHaveText("No data before Nov 20");
});

for (const theme of ["light", "dark"] as const) {
  test(`the lines use the data colours (${theme} theme)`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), theme);
    await page.clock.setFixedTime(NOW);
    await page.goto(`${SITE}&range=7d`);
    const plot = page.locator("#plot");
    await expect(plot.locator("path.plot-line").first()).toBeVisible();
    const colours = await plot.evaluate((el) => {
      const token = (name: string) => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.color = `var(${name})`;
        const colour = getComputedStyle(probe).color;
        probe.remove();
        return colour;
      };
      const stroke = (sel: string) => {
        const path = el.querySelector(sel);
        return path ? getComputedStyle(path).stroke : null;
      };
      return {
        line: stroke("path.plot-line:not(.plot-line--prev)") === token("--dash-data"),
        prev: stroke("path.plot-line--prev") === token("--dash-data-prev"),
        prevFill: getComputedStyle(el.querySelector("path.plot-line--prev") as Element).fill,
      };
    });
    expect(colours).toEqual({ line: true, prev: true, prevFill: "none" });
  });
}

test("the days before the first stored day get one block and one label", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW);
  // The site started 12 days into the 30-day range.
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "17"));
  await page.goto(`${SITE}&range=30d`);
  const plot = page.locator("#plot");
  await expect(plot.locator(".plot-void-label")).toHaveText("No data before Nov 19");
  // The days before the first data are a gap: the line has 17 full days, and no block marks the gap.
  await expect(plot.locator("rect.plot-void")).toHaveCount(0);
  expect(
    (await plot.locator("path.plot-line:not(.plot-line--partial)").getAttribute("d"))?.match(/[ML]/g),
  ).toHaveLength(17);
  await expect(plot.getByRole("img")).toHaveAccessibleName(/No data before Nov 19\./);

  await page.goto(`${SITE}&range=7d`);
  await expect(plot.locator("path.plot-line").first()).toBeVisible();
  await expect(plot).not.toContainText("No data before");
});

test("a site with data before the range has no block, and a filter hides it", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto(`${SITE}&range=30d`);
  const plot = page.locator("#plot");
  await expect(plot.locator("path.plot-line").first()).toBeVisible();
  await expect(plot).not.toContainText("No data before");

  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "17"));
  await page.goto(`${SITE}&range=30d&f.browser=Chrome`);
  await expect(plot.locator("path.plot-line").first()).toBeVisible();
  await expect(plot.locator(".plot-void-label")).toHaveCount(0);
});

test("the plot is 280 px high, and 200 px under 900 px", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SITE}&range=30d`);
  await expect(page.locator("#plot")).toHaveCSS("height", "280px");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#plot")).toHaveCSS("height", "200px");
});

test("an empty period before has no bars and no legend entry", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "17"));
  await page.goto(`${SITE}&range=30d`);
  const plot = page.locator("#plot");
  await expect(plot.locator("path.plot-line").first()).toBeVisible();
  await expect(plot.locator("path.plot-line--prev")).toHaveCount(0);
  await expect(page.locator("#plot-legend .plot-legend-item")).toHaveText(["Last 30 days", "Today so far"]);

  await page.goto(`${SITE}&range=7d`);
  await expect(plot.locator("path.plot-line--prev").first()).toBeVisible();
  await expect(page.locator("#plot-legend")).toContainText("Period before");
});

test("on a phone, 12 months show the month names that have room, in full", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}&range=12m`);
  const labels = page.locator("#axis .plot-axis-label:visible");
  await expect(labels).toHaveText(["Dec", "Feb", "Apr", "Jun", "Aug", "This month"]);
  const cut = await labels.evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).length);
  expect(cut).toBe(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(labels).toHaveCount(13);
});

for (const width of [390, 1440]) {
  test(`${width} px: each label of the axis stands under its data point, in full`, async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width, height: 900 });
    const custom = (days: number) =>
      `custom&to=2026-12-05&from=${new Date(Date.UTC(2026, 11, 6 - days)).toISOString().slice(0, 10)}`;
    for (const range of ["today", "7d", "30d", "12m", "realtime", custom(5), custom(20), custom(90), custom(200)]) {
      await page.goto(`${SITE}&range=${range}`);
      const labels = page.locator("#axis .plot-axis-label:visible");
      await expect(labels.first()).toBeVisible();
      const plot = (await page.locator("#plot svg.plot-svg").boundingBox())!;
      const boxes = await labels.evaluateAll((els) =>
        els.map((el) => {
          const { left, right } = el.getBoundingClientRect();
          return { text: el.textContent, at: Number((el as HTMLElement).dataset.at), left, right };
        }),
      );
      expect(boxes.length, range).toBeGreaterThanOrEqual(3);
      boxes.forEach(({ text, at, left, right }, i) => {
        const x = plot.x + at * plot.width;
        const name = `${range}: ${text}`;
        // Only a label at the right edge moves, and it still stands over its point.
        if (right < plot.x + plot.width - 0.5) expect(Math.abs((left + right) / 2 - x), name).toBeLessThanOrEqual(1);
        expect(left, name).toBeLessThanOrEqual(x);
        expect(right, name).toBeGreaterThanOrEqual(x);
        expect(right, name).toBeLessThanOrEqual(plot.x + plot.width + 0.5);
        if (i > 0) expect(left - boxes[i - 1].right, name).toBeGreaterThanOrEqual(4);
      });
    }
  });
}

test("on a phone, the hour of the peak is over its label", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T23:30:00Z"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}&range=yesterday`);
  const label = (await page.locator("#axis .plot-axis-label", { hasText: "18:00" }).boundingBox())!;
  const plot = (await page.locator("#plot").boundingBox())!;
  await page.mouse.move(label.x + label.width / 2, plot.y + plot.height / 2);
  await expect(page.locator("#plot .plot-tip-date")).toContainText("18:00");
});

test("on a phone, the foot of the overview panel is two lines", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}&range=30d`);
  await expect(page.locator("#change")).toContainText("Up 40% on the 30 days before.");
  await expect(page.locator("#change .overview-best")).toBeHidden();
  await expect(page.locator("#plot-legend .plot-legend-item:visible")).toHaveText(["Last 30 days", "Period before"]);
  const heights = await page.evaluate(() =>
    ["#change", "#plot-legend"].map((sel) => {
      const el = document.querySelector(sel) as HTMLElement;
      return Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight));
    }),
  );
  expect(heights).toEqual([1, 1]);
  // The foot has one height for each range, so that its loading frame fits.
  for (const range of ["30d", "today", "12m", "realtime"]) {
    await page.goto(`${SITE}&range=${range}`);
    await expect(page.locator(".overview-foot")).toHaveCSS("height", "72px");
    const foot = page.locator(".overview-foot");
    expect(await foot.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  }
  await page.goto(`${SITE}&range=30d`);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("#change")).toContainText("The best day was");
  await expect(page.locator("#plot-legend")).toContainText("Last 30 days");
});

test("on the first day, Today has no change and says that there is nothing to compare", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-first-day", "0"));
  await page.goto("/site/?id=landing&range=today");
  await expect(page.locator("#change")).toHaveText("No data in the period before.");
  await expect(page.locator('#metrics .metric-change [role="img"]')).toHaveCount(0);
});
