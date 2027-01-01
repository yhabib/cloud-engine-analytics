import { expect, test } from "./helpers.ts";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// The targets that match and whose hit area is under 44 px. A list row is not in it: its hit area is the full row.
async function smallTargets(page: import("@playwright/test").Page, selector: string) {
  return page.evaluate((sel) => {
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      el.scrollIntoView({ block: "center" });
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = (px: number, py: number) => {
        const at = document.elementFromPoint(px, py);
        return !!at && (at === el || el.contains(at));
      };
      if (!hit(x, y)) continue;
      if (![hit(x - 21, y), hit(x + 21, y), hit(x, y - 21), hit(x, y + 21)].every(Boolean))
        small.push(`${el.className} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 24)}"`);
    }
    return small;
  }, selector);
}

test("touch: each small target of the site page has a hit area of 44 px", async ({ page }) => {
  await page.goto("/site/?id=landing&range=30d");
  await expect(page.locator("#metrics [data-metric]").first()).toBeVisible();
  await expect(page.locator(".ledger-more").first()).toBeVisible();
  expect(await smallTargets(page, "header.dash-top :is(a, button), main button:not(.ledger-pick)")).toEqual([]);
});

test("touch: the filters, the hours switch, the funnel field and the note field have a hit area of 44 px", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "e2e-funnels",
      JSON.stringify({ landing: [{ name: "Buy", steps: [{ path: "/" }, { event: "signup" }] }] }),
    ),
  );
  await page.goto("/site/?id=landing&range=today&funnel=Buy&f.path=/docs/&f.browser=Firefox");
  const pick = page.getByLabel("Funnel", { exact: true });
  await expect(pick).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear all" })).toBeVisible();
  expect(await smallTargets(page, ".filter-bar button, .dash-zone-switch")).toEqual([]);
  const field = (el: HTMLElement) => [el.offsetHeight >= 44, Number.parseFloat(getComputedStyle(el).fontSize) >= 16];
  expect(await pick.evaluate(field)).toEqual([true, true]);
  const conversions = page.locator(".ledger-section--conversions");
  await conversions.locator(".ledger-tabbtn").click();
  await page.getByRole("menuitemradio", { name: "Notes" }).click();
  expect(await conversions.locator(".notes-add .input").first().evaluate(field)).toEqual([true, true]);
});

test("touch: each small target of the settings page has a hit area of 44 px", async ({ page }) => {
  await page.goto("/settings/");
  await expect(page.getByRole("switch").first()).toBeVisible();
  expect(await smallTargets(page, "main :is(button, input.switch, summary)")).toEqual([]);
});

test("touch: a signed-out phone shows the full site name, and the theme is in the menu", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await page.goto("/site/?id=landing&range=30d");
  const name = page.locator(".dash-switch span").first();
  await expect(name).toHaveText("landing");
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator("header [data-theme-toggle]")).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("menu", { name: "Menu" });
  await expect(menu.locator("a")).toHaveText(["Sites", "Docs"]);
  await menu.getByRole("menuitem", { name: "Theme: System" }).click();
  await expect(menu.getByRole("menuitem", { name: /^Theme: (Light|Dark)$/ })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", /light|dark/);
});

test("320 px: the compare button, the tabs and each goal of Settings fit", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "e2e-goals",
      JSON.stringify({ landing: [{ name: "Read the docs", kind: { path: "/docs/*" }, currency: "USD" }] }),
    ),
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/site/?id=landing");
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  const compare = page.getByRole("button", { name: "vs previous period" });
  const room = await compare.evaluate((el) => {
    const text = el.querySelector(".cmp-btn-short")!.getBoundingClientRect();
    return el.getBoundingClientRect().right - text.right;
  });
  expect(room).toBeGreaterThanOrEqual(4);
  await expect(page.locator(".ledger-section--locations").getByRole("tablist")).toBeHidden();
  const name = page.locator(".ledger-goals .ledger-key span", { hasText: "Read the docs" }).first();
  expect(await name.evaluate((el) => el.clientWidth)).toBeGreaterThan(50);

  await page.goto("/settings/");
  const remove = page.getByRole("button", { name: "Remove goal Read the docs" });
  await expect(remove).toBeVisible();
  const box = await remove.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
});
