import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";

test("events: picking an event shows its per-day trend and clicking again hides it", async ({ page }) => {
  await page.goto(SITE);
  const events = page.locator(".ledger-events");
  const signup = events.getByRole("button", {
    name: "Select signup",
    exact: true,
  });
  const download = events.getByRole("button", {
    name: "Select download",
    exact: true,
  });

  await expect(signup).toHaveAttribute("aria-pressed", "false");
  await expect(download).toHaveAttribute("aria-pressed", "false");
  await expect(events.locator(".ledger-trend")).toHaveCount(0);

  await signup.click();
  await expect(signup).toHaveAttribute("aria-pressed", "true");
  await expect(download).toHaveAttribute("aria-pressed", "false");

  const trend = events.locator(".ledger-trend");
  await expect(trend).toBeVisible();
  await expect(trend.getByRole("heading", { name: "signup per day", exact: true })).toBeVisible();
  await expect(trend.getByRole("img", { name: /signup per day/ })).toBeVisible();

  await download.click();
  await expect(signup).toHaveAttribute("aria-pressed", "false");
  await expect(download).toHaveAttribute("aria-pressed", "true");
  await expect(trend.getByRole("heading", { name: "download per day", exact: true })).toBeVisible();
  await expect(trend.getByRole("img", { name: /download per day/ })).toBeVisible();

  await download.click();
  await expect(download).toHaveAttribute("aria-pressed", "false");
  await expect(events.locator(".ledger-trend")).toHaveCount(0);
});

test("events: trend can be toggled with the keyboard", async ({ page }) => {
  await page.goto(SITE);
  const events = page.locator(".ledger-events");
  const signup = events.getByRole("button", {
    name: "Select signup",
    exact: true,
  });
  const download = events.getByRole("button", {
    name: "Select download",
    exact: true,
  });

  // Tab from the preceding Devices tablist until reaching the first event button.
  await page.getByRole("tablist", { name: "Devices", exact: true }).getByRole("tab").first().focus();
  for (let i = 0; i < 10; i++) {
    if (await signup.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(signup).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(signup).toHaveAttribute("aria-pressed", "true");
  const trend = events.locator(".ledger-trend");
  await expect(trend.getByRole("heading", { name: "signup per day", exact: true })).toBeVisible();

  // The next row starts with its filter button.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(download).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(download).toHaveAttribute("aria-pressed", "true");
  await expect(trend.getByRole("heading", { name: "download per day", exact: true })).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(download).toHaveAttribute("aria-pressed", "false");
  await expect(events.locator(".ledger-trend")).toHaveCount(0);
});

test("events: trend fits a 360 px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(SITE);
  const events = page.locator(".ledger-events");
  await events.getByRole("button", { name: "Select signup", exact: true }).click();
  const trend = events.locator(".ledger-trend");
  await expect(trend).toBeVisible();

  const box = await trend.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("events: in realtime no rate is above 100%", async ({ page }) => {
  await page.goto("/site/?id=landing&range=realtime");
  const rows = page.locator(".ledger-events .ledger-row");
  await expect(rows.first()).toBeVisible();
  const rates = await rows.locator('.ledger-share[aria-label$="of visitors"]').allTextContents();
  for (const text of rates) expect(Number.parseInt(text, 10), text).toBeLessThanOrEqual(100);
  // The divisor is today's visitors; the all-fixture events (90 visitors) cap at 100% against a smaller day.
  const visitors = Number(await rows.first().locator(".ledger-value").textContent());
  expect(visitors).toBeGreaterThan(0);
});
