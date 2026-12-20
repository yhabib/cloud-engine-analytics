import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
// Host to visitors. The sum is 305.
const REFERRERS = {
  "(none)": 90,
  "www.google.de": 60,
  "t.co": 55,
  "news.ycombinator.com": 40,
  "chatgpt.com": 30,
  "gemini.google.com": 10,
  "mail.google.com": 12,
  "blog.example": 8,
};

const panel = (page: Page) => page.locator("#ledger-panel-channels");
const rows = (page: Page) => panel(page).locator(".ledger-row");

test.beforeEach(async ({ page }) => {
  await page.addInitScript((rows) => localStorage.setItem("e2e-referrers", JSON.stringify(rows)), REFERRERS);
});

test("channels: Sources opens on Channels, and the channels sum to the referrers", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByRole("tab", { name: "Channels", exact: true })).toHaveAttribute("aria-selected", "true");

  await step(page, "the channels, most visitors first, with AI assistants as one line", async () => {
    await expect(rows(page).locator(".ledger-key")).toHaveText([
      "Social",
      "Direct",
      "Search",
      "AI assistants",
      "Email",
      "Referral",
    ]);
    const values = await rows(page).locator(".ledger-value").allTextContents();
    expect(values.map(Number)).toEqual([95, 90, 60, 40, 12, 8]);
    expect(values.map(Number).reduce((a, b) => a + b, 0)).toBe(Object.values(REFERRERS).reduce((a, b) => a + b, 0));
  });

  await step(page, "the Referrers tab shows a readable name, with the host in the title", async () => {
    await page.getByRole("tab", { name: "Referrers", exact: true }).click();
    const referrers = page.locator("#ledger-panel-referrers");
    await expect(referrers.locator(".ledger-key", { hasText: "Hacker News" }).locator("span[title]")).toHaveAttribute(
      "title",
      "news.ycombinator.com",
    );
    await expect(referrers.locator(".ledger-key", { hasText: /^X$/ }).locator("span[title]")).toHaveAttribute(
      "title",
      "t.co",
    );
    await expect(referrers.locator('.ledger-pick[title="Show only Hacker News (news.ycombinator.com)"]')).toHaveCount(
      1,
    );
    await expect(referrers.locator(".ledger-key", { hasText: "blog.example" }).locator("span[title]")).toHaveCount(0);
  });
});

test("channels: a click on Social filters the page to each social host", async ({ page }) => {
  await page.goto(SITE);
  await rows(page).filter({ hasText: "Social" }).locator(".ledger-pick").click();
  await expect(page).toHaveURL(/f\.referrer=/);
  const keys = new URL(page.url()).searchParams.getAll("f.referrer");
  expect(keys).toEqual(["t.co", "news.ycombinator.com"]);
});

test("channels: the default fixture has one channel", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("e2e-referrers"));
  await page.goto(SITE);
  await expect(rows(page).locator(".ledger-key")).toHaveText(["Referral"]);
  await expect(rows(page).locator(".ledger-value")).toHaveText(["402"]);
});
