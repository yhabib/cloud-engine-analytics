import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const SITE = "/site/?id=landing&range=7d";
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const share = (page: Page) => page.getByRole("button", { name: "Share" });
const menu = (page: Page) => page.getByRole("menu", { name: "Share" });
const item = (page: Page, name: string) => menu(page).getByRole("menuitem", { name });

async function open(page: Page, path = SITE) {
  await page.goto(path);
  await expect(share(page)).toBeEnabled();
  await share(page).click();
  await expect(menu(page)).toBeVisible();
}

test("share: the menu copies the link and the summary, and says that the site is public", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);

  await step(page, "the four actions, with the first in focus", async () => {
    await expect(menu(page).getByRole("menuitem")).toHaveText([
      "Copy link",
      "Copy summary",
      "Copy picture",
      "Download picture",
    ]);
    await expect(item(page, "Copy link")).toBeFocused();
  });

  await step(page, "Copy link copies the address and reads Copied for a moment", async () => {
    await item(page, "Copy link").click();
    await expect(menu(page).getByRole("menuitem").first()).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    await expect(menu(page).getByRole("menuitem").first()).toHaveText("Copy link");
  });

  await step(page, "Copy summary copies the sentence of the view", async () => {
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "Copy summary")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu(page).getByRole("menuitem").nth(1)).toHaveText("Copied");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(
      /^landing had [\d,]+ visitors in the last 7 days\. (Up|Down) \d+% on .+\.$|^landing had [\d,]+ visitors in the last 7 days\. The same as .+\.$/,
    );
  });

  await step(page, "the status line says who can read, with a link to Settings for an owner", async () => {
    const status = page.locator("[data-share-status]");
    await expect(status).toHaveText("Public: anyone with this link can read. Settings");
    await expect(status.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings/");
  });

  await step(page, "Escape closes the menu and gives the focus back", async () => {
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(share(page)).toBeFocused();
  });
});

test("share: Download picture gives a PNG of 1200 x 630 with no request to another host", async ({ page }) => {
  await open(page);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  const [download] = await Promise.all([page.waitForEvent("download"), item(page, "Download picture").click()]);
  expect(download.suggestedFilename()).toMatch(/^landing-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.png$/);
  const bytes = await readFile(await download.path());
  expect([...bytes.subarray(0, 8)]).toEqual(PNG);
  // The IHDR chunk holds the width and the height.
  expect(bytes.readUInt32BE(16)).toBe(1200);
  expect(bytes.readUInt32BE(20)).toBe(630);
  await expect(menu(page).getByRole("menuitem").last()).toHaveText("Downloaded");

  const origin = new URL(page.url()).origin;
  expect(requests.filter((url) => !url.startsWith("blob:") && new URL(url).origin !== origin)).toEqual([]);
  expect(requests.filter((url) => !url.startsWith("blob:") && !/\.woff2?$/.test(new URL(url).pathname))).toEqual([]);
});

test("share: Copy picture puts a PNG in the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await item(page, "Copy picture").click();
  await expect(menu(page).getByRole("menuitem").nth(2)).toHaveText("Copied");
  const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((entry) => entry.types));
  expect(types).toContain("image/png");
});

test("share: a private site says Private, and a viewer gets no status line", async ({ page }) => {
  await open(page, "/site/?id=shop");
  await expect(page.locator("[data-share-status]")).toHaveText("Private: only owners and viewers can read. Settings");

  await page.addInitScript(() => localStorage.setItem("e2e-viewer", "shop"));
  await open(page, "/site/?id=shop");
  await expect(menu(page).getByRole("menuitem")).toHaveCount(4);
  await expect(page.locator("[data-share-status]")).toHaveCount(0);
});

test("share: a signed-out visitor of a public site sees Public and no link to Settings", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await open(page);
  const status = page.locator("[data-share-status]");
  await expect(status).toHaveText("Public: anyone with this link can read.");
  await expect(status.getByRole("link")).toHaveCount(0);
});

test("share: at 390 px the button keeps its name and the menu stays inside the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await open(page);
  const box = await page.locator(".share-menu").boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
