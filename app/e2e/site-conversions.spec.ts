import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing&range=30d";
const tabs = (page: import("@playwright/test").Page) =>
  page.getByRole("tablist", { name: "Conversions", exact: true }).getByRole("tab");

test("a site with no goals, no events and no funnels shows one panel with one next step", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-empty-stats", "1"));
  await page.goto(SITE);
  const panel = page.locator(".ledger-section--conversions");
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveClass(/\bpanel\b/);
  await expect(tabs(page)).toHaveText(["Goals", "Events", "Funnels", "Notes"]);
  await expect(tabs(page).first()).toHaveAttribute("aria-selected", "true");
  await expect(panel.locator(".panel-empty:visible")).toHaveCount(1);
  await expect(panel.locator(".panel-empty:visible")).toContainText("No goals yet.");
  await expect(panel.getByRole("link", { name: "Add a goal" })).toHaveAttribute("href", "/settings/#goals-landing");
  // The old stacked sections are gone.
  await expect(page.getByRole("heading", { name: /^(Goals|Events|Funnels|Notes)$/ })).toHaveCount(0);
});

test("a viewer of a site with no goals and no funnels sees only Events", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("e2e-empty-stats", "1");
    localStorage.setItem("e2e-viewer", "landing");
  });
  await page.goto(SITE);
  await expect(tabs(page)).toHaveText(["Events"]);
  const panel = page.locator(".ledger-section--conversions");
  // The snippet is for the owner. A viewer reads one line, in a panel of the height of one row.
  await expect(panel.locator(".ledger-events--quiet")).toHaveText("No custom events in this period.");
  await expect(panel.locator(".ledger-snippet")).toHaveCount(0);
  expect((await panel.getByRole("tabpanel").boundingBox())!.height).toBeLessThan(60);
  await expect(panel.getByRole("link")).toHaveCount(0);
});

test("a site with events and no goals opens on Events", async ({ page }) => {
  await page.goto(SITE);
  await expect(tabs(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#ledger-panel-events .ledger-row")).toHaveCount(2);
  await expect(page.locator("#ledger-panel-goals")).toBeHidden();
});

test("the empty Events tab gives the track snippet with a Copy button", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => localStorage.setItem("e2e-empty-stats", "1"));
  await page.goto(SITE);
  await tabs(page).nth(1).click();
  const events = page.locator("#ledger-panel-events");
  await expect(events).toContainText("No custom events in this period.");
  await expect(events.locator("code")).toHaveText('window.cea?.track("signup")');
  await events.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(events.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('window.cea?.track("signup")');
});

test("the key N selects the Notes tab and puts the focus in the note field", async ({ page }) => {
  await page.goto(SITE);
  await expect(tabs(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("n");
  await expect(tabs(page).nth(3)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#notes").getByRole("textbox", { name: /^Note for / })).toBeFocused();
});

test("an address with a funnel opens on Funnels and selects that funnel", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "e2e-funnels",
      JSON.stringify({
        landing: [
          { name: "Checkout", steps: [{ event: "add_to_cart" }, { event: "purchase" }] },
          { name: "Docs", steps: [{ path: "/docs/*" }, { event: "signup" }] },
        ],
      }),
    );
  });
  await page.goto(`${SITE}&funnel=Docs`);
  await expect(tabs(page).nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#ledger-panel-funnels").getByLabel("Funnel", { exact: true })).toHaveValue("Docs");
});

test("in Realtime the panel has Events and, for an owner, Notes", async ({ page }) => {
  await page.goto("/site/?id=landing&range=realtime");
  await expect(tabs(page)).toHaveText(["Events", "Notes"]);
  await expect(tabs(page).first()).toHaveAttribute("aria-selected", "true");
});
