import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

// The setup code of the stub (e2e/stub-api.ts), as the canister log shows it.
const CODE = "0001-0aff-1020-3040-5060-7080-90a0-b0c0";
const LOG_LINE = `Setup code: ${CODE} (enter it in the dashboard to become the first owner; it works one time)`;

async function noOwner(page: Page) {
  await page.addInitScript(() => {
    // Only the first load of the test: a later load keeps what the test did.
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("e2e-no-owner", "1");
    localStorage.setItem("e2e-no-public-sites", "1");
  });
}

for (const width of [1440, 390]) {
  test(`no owner yet, ${width} px: the setup code makes the first owner`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await noOwner(page);
    const block = page.locator('[data-owner-setup="code"]');
    await step(page, "the steps of the setup code", async () => {
      await page.goto("/");
      await expect(block).toContainText("This dashboard has no owner yet.");
      await expect(block.locator(".owner-steps > li")).toHaveCount(3);
      await expect(block).toContainText("Logs");
      await expect(block).toContainText("Each member of your engine can read this log");
      // The CLI command is a fallback that is closed at first.
      await expect(block.locator("[data-command]")).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
    await step(page, "an empty field and a wrong code", async () => {
      await block.getByRole("button", { name: "Become the owner" }).click();
      await expect(block.getByRole("alert")).toHaveText("Enter the setup code.");
      await block.getByLabel("Paste the code here.").fill("0000-0000-0000-0000-0000-0000-0000-0000");
      await page.keyboard.press("Enter");
      await expect(block.getByRole("alert")).toContainText("This code is not correct.");
      await expect(block).toBeVisible();
    });
    await step(page, "the whole log line, with the keyboard", async () => {
      await block.getByLabel("Paste the code here.").fill(LOG_LINE);
      await page.keyboard.press("Enter");
      // The identity is the owner of a dashboard with sites: the list opens, with the owner tools.
      await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
      await expect(page.locator("[data-add-site]")).toBeVisible();
      await expect(page.locator(".owner-setup")).toHaveCount(0);
    });
    await step(page, "a reload stays in", async () => {
      await page.reload();
      await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
      await expect(page.locator(".owner-setup")).toHaveCount(0);
    });
  });
}

test("no owner yet: the code can be written to the log again, and the CLI command is a fallback", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await noOwner(page);
  await page.goto("/?canister=aaaaa-aa");
  const block = page.locator('[data-owner-setup="code"]');
  await block.getByText("The log has no setup code").click();
  await block.getByRole("button", { name: "Write the code again" }).click();
  await expect(block).toContainText("Load the Logs tab again");

  await block.getByText("Use the icp CLI").click();
  const command = block.locator("[data-command]");
  const principal = await block.locator("[data-principal]").innerText();
  await expect(command).toHaveText(`icp canister call -n ic aaaaa-aa add_owner '(principal "${principal}")'`);
  const pre = block.locator(".command:has([data-command])").locator("pre");
  expect(await pre.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await block.locator(".command:has([data-command])").getByRole("button", { name: "Copy" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await command.innerText());
  await block.getByRole("button", { name: "Check again" }).click();
  await expect(block.locator("[data-owner-status]")).toHaveText(/still not an owner/);
  // The fallback stays open after the check.
  await expect(command).toBeVisible();
});

test("no owner yet: Settings and a site page show the setup code step", async ({ page }) => {
  await noOwner(page);
  await page.goto("/settings/");
  await expect(page.locator('[data-owner-setup="code"]').getByLabel("Paste the code here.")).toBeVisible();
  await page.goto("/site/?id=shop");
  const block = page.locator('[data-owner-setup="code"]');
  await block.getByLabel("Paste the code here.").fill(CODE);
  await block.getByRole("button", { name: "Become the owner" }).click();
  await expect(page.locator("#plot")).toBeVisible();
});

test("no owner yet, signed out: the page asks for the sign-in, not for a code", async ({ page }) => {
  await noOwner(page);
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.goto("/");
  await expect(page.locator("[data-notice]")).toContainText("Sign in with Internet Identity to set it up.");
  await expect(page.locator(".owner-setup")).toHaveCount(0);
});

test("no owner yet: another person became the owner first, so the block changes to the invite text", async ({
  page,
}) => {
  await noOwner(page);
  await page.goto("/");
  const block = page.locator('[data-owner-setup="code"]');
  await expect(block).toBeVisible();
  await page.evaluate(() => {
    localStorage.removeItem("e2e-no-owner");
    localStorage.setItem("e2e-viewer", "");
  });
  await block.getByLabel("Paste the code here.").fill(CODE);
  await block.getByRole("button", { name: "Become the owner" }).click();
  await expect(page.locator('[data-owner-setup="invite"]')).toContainText("Ask an owner of this dashboard");
  await expect(page.locator("#setup-code")).toHaveCount(0);
});

test("no owner yet, site page: Check again sees that another person is the owner now", async ({ page }) => {
  await noOwner(page);
  await page.goto("/site/?id=shop");
  const block = page.locator('[data-owner-setup="code"]');
  await block.getByText("Use the icp CLI").click();
  await page.evaluate(() => {
    localStorage.removeItem("e2e-no-owner");
    localStorage.setItem("e2e-viewer", "");
  });
  await block.getByRole("button", { name: "Check again" }).click();
  await expect(page.locator('[data-owner-setup="invite"]')).toContainText("Ask an owner of this dashboard");
});

test("no owner yet: a claim whose reply is lost still opens the sites", async ({ page }) => {
  await noOwner(page);
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("e2e-lose-reply", "1"));
  const block = page.locator('[data-owner-setup="code"]');
  await block.getByLabel("Paste the code here.").fill(CODE);
  await block.getByRole("button", { name: "Become the owner" }).click();
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await expect(page.locator(".owner-setup")).toHaveCount(0);
});

test("no owner yet, with a public site: the note points to the setup code step in Settings", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-no-owner", "1"));
  await page.goto("/");
  await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
  const note = page.locator('[data-viewer-note="no-owner"]');
  await expect(note).toContainText("This dashboard has no owner yet.");
  await expect(note).not.toContainText("invite");
  await note.getByRole("link", { name: "Become the owner in Settings" }).click();
  await expect(page.locator('[data-owner-setup="code"]').getByLabel("Paste the code here.")).toBeVisible();
});

test('no owner yet: Check again and then a correct code opens the sites with no "no access" text between', async ({
  page,
}) => {
  await noOwner(page);
  await page.goto("/");
  const block = page.locator('[data-owner-setup="code"]');
  await block.getByText("Use the icp CLI").click();
  await block.getByRole("button", { name: "Check again" }).click();
  await expect(block.locator("[data-owner-status]")).toHaveText(/still not an owner/);
  await page.evaluate(() => localStorage.setItem("e2e-slow", "600"));
  await block.getByLabel("Paste the code here.").fill(CODE);
  await block.getByRole("button", { name: "Become the owner" }).click();
  await expect(page.locator(".s-list[aria-busy]")).toBeVisible();
  await expect(page.locator(".owner-setup")).toHaveCount(0);
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
});

test("no owner yet: a pasted log line that ends with a new line is correct", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await noOwner(page);
  await page.goto("/");
  await page.getByLabel("Paste the code here.").focus();
  const line = `[0. 2026-12-30T11:16:03.503031353Z]: ${LOG_LINE}\n`;
  await page.evaluate((text) => navigator.clipboard.writeText(text), line);
  await page.keyboard.press("ControlOrMeta+V");
  // The field shows the end of the text, not the empty line after it.
  await expect(page.getByLabel("Paste the code here.")).toHaveValue(line.replace("\n", " "));
  await page.getByRole("button", { name: "Become the owner" }).click();
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await expect(page.locator(".owner-setup")).toHaveCount(0);
});

test("the whole setup code shows in its field on a phone, and Enter sends it", async ({ page }) => {
  await noOwner(page);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const field = page.getByLabel("Paste the code here.");
    const fits = () => field.evaluate((el) => [el.scrollWidth <= el.clientWidth, el.scrollHeight <= el.clientHeight]);
    // The example has the length of a code.
    expect(await fits()).toEqual([true, true]);
    await field.fill("ffff-ffff-ffff-ffff-ffff-ffff-ffff-ffff");
    expect(await fits()).toEqual([true, true]);
    expect(await field.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // The field stays in the text column.
    const column = () =>
      field.evaluate((el) => el.closest("form")!.getBoundingClientRect().right - el.getBoundingClientRect().right);
    expect(await column()).toBeGreaterThanOrEqual(0);
    await field.press("Enter");
    await expect(page.locator(".owner-error")).toContainText("This code is not correct.");
  }
});

test("the setup code field and its button have one height and one line on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await noOwner(page);
  await page.goto("/");
  const field = await page.getByLabel("Paste the code here.").boundingBox();
  const button = await page.getByRole("button", { name: "Become the owner" }).boundingBox();
  expect(field!.height).toBe(button!.height);
  expect(field!.y).toBe(button!.y);
});
