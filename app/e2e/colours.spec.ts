import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const OLD_BLUE_BACKGROUNDS = ["rgb(43, 87, 201)", "rgb(31, 68, 166)", "rgb(123, 162, 255)", "rgb(155, 185, 255)"];

async function setTheme(page: Page, theme: "light" | "dark") {
  const button = page.getByRole("button", { name: /^Theme: / });
  for (let i = 0; i < 3; i++) {
    const current = await page.locator("html").getAttribute("data-theme");
    if (current === theme) return;
    await button.click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

async function assertNoBlueBackgrounds(page: Page) {
  const offenders = await page.evaluate((forbidden) => {
    const hits: string[] = [];
    for (const el of document.querySelectorAll("*")) {
      const bg = getComputedStyle(el).backgroundColor;
      if (forbidden.includes(bg)) {
        hits.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")}: ${bg}`);
      }
    }
    return hits;
  }, OLD_BLUE_BACKGROUNDS);
  expect(offenders, "elements with removed blue background").toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  test(`colours and primary button styling (${theme} theme)`, async ({ page }) => {
    await step(page, `open / in ${theme} theme and check primary button and spacing`, async () => {
      await page.goto("/");
      await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
      await setTheme(page, theme);
      await assertNoBlueBackgrounds(page);

      const addSite = page.getByRole("link", { name: "Add site" });
      const signOut = page.locator("header .dash-pill");
      await expect(addSite).toBeVisible();
      await expect(signOut).toBeVisible();

      const [addStyle, pillStyle] = await Promise.all([
        addSite.evaluate((el) => {
          const s = getComputedStyle(el);
          return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
        }),
        signOut.evaluate((el) => {
          const s = getComputedStyle(el);
          return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
        }),
      ]);
      expect(addStyle).toEqual(pillStyle);

      const [skyBox, addBox] = await Promise.all([page.locator(".dash-sky").boundingBox(), addSite.boundingBox()]);
      expect(skyBox, ".dash-sky has a box").not.toBeNull();
      expect(addBox, "Add site link has a box").not.toBeNull();
      if (skyBox && addBox) {
        expect(addBox.y - (skyBox.y + skyBox.height)).toBeGreaterThanOrEqual(16);
      }
    });

    await step(page, `open /site/?id=landing with shortcuts dialog in ${theme} theme`, async () => {
      await page.goto("/site/?id=landing");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
      const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      await expect(dialog).toBeVisible();
      const singleKeys = dialog.getByRole("switch", { name: "Single-key shortcuts" });
      if (!(await singleKeys.isChecked())) {
        await singleKeys.click();
      }
      await expect(singleKeys).toBeChecked();
      await assertNoBlueBackgrounds(page);
    });

    await step(page, `open /settings/ in ${theme} theme and check primary button and switches`, async () => {
      await page.goto("/settings/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("#sites-section").getByRole("cell", { name: "landing", exact: true })).toBeVisible();
      await assertNoBlueBackgrounds(page);

      const createSite = page.getByRole("button", { name: "Create site" });
      const signOut = page.locator("header .dash-pill");
      const [createStyle, pillStyle] = await Promise.all([
        createSite.evaluate((el) => {
          const s = getComputedStyle(el);
          return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
        }),
        signOut.evaluate((el) => {
          const s = getComputedStyle(el);
          return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
        }),
      ]);
      expect(createStyle).toEqual(pillStyle);
    });
  });
}
