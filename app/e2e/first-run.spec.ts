import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

// The setup code of the stub (e2e/stub-api.ts).
const CODE = "0001-0aff-1020-3040-5060-7080-90a0-b0c0";

// A new install: no owner, no site. Only the first load of the test: a later load keeps what the test did.
async function newInstall(page: Page, extra: string[] = []) {
  await page.addInitScript((keys) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const key of ["e2e-no-owner", "e2e-no-sites", ...keys]) localStorage.setItem(key, "1");
  }, extra);
}

// Moves the focus with Tab until it is on the element.
async function tabTo(page: Page, selector: string) {
  const target = page.locator(selector);
  for (let n = 0; n < 40; n++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Tab did not reach ${selector}`);
}

async function focusRing(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el?.matches(":focus-visible")) return false;
    const s = getComputedStyle(el);
    return (s.outlineStyle !== "none" && s.outlineWidth !== "0px") || s.boxShadow !== "none";
  });
}

for (const width of [1440, 390]) {
  test(`a new install, signed out, ${width} px: the page says what comes next`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await newInstall(page, ["e2e-signed-out"]);
    await page.goto("/");
    const block = page.locator("[data-new-install]");
    await expect(block).toContainText("This dashboard is new.");
    await expect(block).toContainText("You then enter the setup code from the log of the backend.");
    // The one "Sign in" button is in the header.
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(1);
    await expect(page.locator("main").getByRole("button")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.locator('[data-owner-setup="code"]')).toBeVisible();
  });
}

test("a new install, with the keyboard only: the setup code, the first site, the tag", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await newInstall(page, ["e2e-no-data"]);
  await page.goto("/");
  await step(page, "the setup code", async () => {
    await expect(page.locator('[data-owner-setup="code"]')).toBeVisible();
    await tabTo(page, "#setup-code");
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.type(CODE);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Become the owner" })).toBeFocused();
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.press("Enter");
  });
  const waiting = page.locator("[data-waiting]");
  await step(page, "the first site, with one line of success", async () => {
    await expect(page.locator("[data-claimed]")).toHaveText("You are the owner.");
    await expect(page.locator("[data-claimed]")).toHaveAttribute("role", "status");
    await expect(page.getByRole("heading", { name: "Add your first site" })).toBeVisible();
    await expect(page.locator("[data-sites]")).toHaveCount(0);
    // The next step has the focus, and nothing is filled in.
    const id = page.getByLabel("Site ID");
    await expect(id).toBeFocused();
    expect(await focusRing(page)).toBe(true);
    await expect(id).toHaveValue("");
    await expect(page.getByLabel("Origins")).toHaveValue("");
    await expect(page.getByLabel("Origins")).toHaveAttribute("placeholder", "https://example.com");
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-form-error]")).toHaveText("A site ID is 1-64 characters of a-z, 0-9 and -.");
    await page.keyboard.type("my-site");
    await page.keyboard.press("Tab");
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.type("https://example.com");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Create site" })).toBeFocused();
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/site\/\?id=my-site/);
    await expect(waiting).toBeVisible();
  });
  await step(page, "the guide of the site with no data", async () => {
    await expect(waiting.locator(".owner-steps > li")).toHaveCount(3);
    await expect(waiting.getByRole("status").filter({ hasText: "Waiting for the first visit…" })).toBeVisible();
    const link = waiting.getByRole("link", { name: "your site" });
    await expect(link).toHaveAttribute("href", "https://example.com");
    await expect(link).toHaveAttribute("target", "_blank");
    // The controls do nothing with no data.
    await expect(page.locator(".bar")).toBeHidden();
    const tag = waiting.locator("[data-snippet]");
    const group = waiting.getByRole("group", { name: "What the tag measures" });
    const views = group.getByRole("radio", { name: "Page views", exact: true });
    const auto = group.getByRole("radio", { name: "Page views, time on page and scroll depth" });
    const outbound = group.getByRole("checkbox", { name: "Clicks on outbound links" });
    const downloads = group.getByRole("checkbox", { name: "Downloads" });
    await expect(views).toBeChecked();
    await expect(outbound).toBeDisabled();
    await expect(downloads).toBeDisabled();
    await expect(tag).toHaveText(
      /\/tracker\.js" data-site-id="my-site" data-canister-url="https:\/\/rrkah-fqaaa-aaaaa-aaaaq-cai\.icp\.net"><\/script>$/,
    );
    await tabTo(page, "[data-waiting] input[type=radio]:checked");
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.press("ArrowDown");
    await expect(auto).toBeChecked();
    await expect(tag).toHaveText(
      /\/tracker\.auto\.js" data-site-id="my-site" data-canister-url="https:\/\/rrkah-fqaaa-aaaaa-aaaaq-cai\.icp\.net"><\/script>$/,
    );
    await page.keyboard.press("Tab");
    await expect(outbound).toBeFocused();
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.press("Space");
    await expect(tag).toHaveText(/ data-auto-events="outbound"><\/script>$/);
    await page.keyboard.press("Tab");
    await expect(downloads).toBeFocused();
    await page.keyboard.press("Space");
    await expect(tag).toHaveText(/ data-auto-events="outbound,downloads"><\/script>$/);
    await tabTo(page, "[data-waiting] .command button");
    expect(await focusRing(page)).toBe(true);
    await page.keyboard.press("Enter");
    await expect(waiting.locator(".command button")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      await waiting.locator("[data-snippet]").innerText(),
    );
  });
  await step(page, "the first visit shows by itself", async () => {
    await page.evaluate(() => localStorage.removeItem("e2e-no-data"));
    await expect(page.locator("#plot")).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".bar")).toBeVisible();
    await expect(waiting).toHaveCount(0);
  });
});

test("a reload of the first-site step has no line of success", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-no-sites", "1"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Add your first site" })).toBeVisible();
  await expect(page.locator("[data-claimed]")).toHaveCount(0);
  await expect(page.getByLabel("Site ID")).not.toBeFocused();
});

test("the choice of the script tag: Page views again gives the first tag, at 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("e2e-no-data", "1"));
  await page.goto("/site/?id=landing");
  const waiting = page.locator("[data-waiting]");
  const tag = waiting.locator("[data-snippet]");
  const first = await tag.innerText();
  await waiting.getByText("Page views, time on page and scroll depth").click();
  await waiting.getByLabel("Downloads").check();
  await expect(tag).toHaveText(/ data-auto-events="downloads"><\/script>$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const label of await waiting.locator("fieldset label").all()) {
    expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
  await waiting.getByText("Page views", { exact: true }).click();
  expect(await tag.innerText()).toBe(first);
  await expect(waiting.getByLabel("Downloads")).toBeDisabled();
  await expect(waiting.getByLabel("Downloads")).not.toBeChecked();
});

for (const width of [1440, 390]) {
  test(`a site with no data, ${width} px: "No visit shows" lists the reasons`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("e2e-no-data", "1"));
    await page.goto("/site/?id=landing");
    const more = page.locator("[data-no-visit]");
    const reasons = more.locator("li");
    await expect(more.locator("summary")).toHaveText("No visit shows");
    await expect(reasons.first()).toBeHidden();
    await more.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(reasons).toHaveCount(5);
    await expect(reasons.nth(4)).toBeVisible();
    const links = more.getByRole("link");
    await expect(links).toHaveCount(4);
    const hrefs = await links.evaluateAll((list) => list.map((a) => (a as HTMLAnchorElement).href));
    // The e2e build has no landing page, like a release build: the links go to the headings in docs/.
    const docs = "https://github.com/yhabib/cloud-engine-analytics/blob/main/docs";
    expect(hrefs).toEqual([
      `${docs}/canister.md#sites`,
      `${docs}/tracker.md#tracker`,
      `${docs}/tracker.md#keep-your-own-visits-out`,
      `${docs}/tracker.md#test-on-localhost`,
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("the docs have each part that the guide links to", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/docs/");
  for (const id of ["origins-title", "csp-title", "optout-title", "docs-localhost", "docs-auto-events"]) {
    await expect(page.locator(`#${id}`)).toHaveCount(1);
  }
});

test("a site with no data: the guide shows after a failed request for its code", async ({ page, problems }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-no-data", "1"));
  let failed = 0;
  await page.route("**/assets/Waiting-*.js", (route) => (failed++ === 0 ? route.abort() : route.continue()));
  await page.goto("/site/?id=landing");
  await expect(page.locator("[data-waiting]")).toBeVisible({ timeout: 15000 });
  expect(failed).toBeGreaterThan(1);
  // The failed request is the one error of this test.
  expect(problems).toEqual(["console error: Failed to load resource: net::ERR_FAILED"]);
  problems.length = 0;
});
