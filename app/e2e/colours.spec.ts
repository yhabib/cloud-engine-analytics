import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const OLD_BLUE_BACKGROUNDS = ["rgb(43, 87, 201)", "rgb(31, 68, 166)", "rgb(123, 162, 255)", "rgb(155, 185, 255)"];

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
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), theme);

    await step(page, `open / in ${theme} theme and check primary button and spacing`, async () => {
      await page.goto("/");
      await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await assertNoBlueBackgrounds(page);

      const addSite = page.getByRole("link", { name: "Add site" });
      await expect(addSite).toBeVisible();
      const addStyle = await addSite.evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
      });
      const [headBox, addBox] = await Promise.all([page.locator("header").boundingBox(), addSite.boundingBox()]);
      expect(headBox, "the header has a box").not.toBeNull();
      expect(addBox, "Add site link has a box").not.toBeNull();
      if (headBox && addBox) {
        expect(addBox.y - (headBox.y + headBox.height)).toBeGreaterThanOrEqual(16);
      }
      // Sign out through the account menu; the Sign in pill shows after it.
      await page.getByRole("button", { name: /^Account:/ }).click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      const signIn = page.locator("header .dash-pill");
      await expect(signIn).toBeVisible();
      const pillStyle = await signIn.evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
      });
      expect(addStyle).toEqual(pillStyle);
    });

    await step(page, `open /site/?id=landing with shortcuts dialog in ${theme} theme`, async () => {
      await page.goto("/site/?id=landing");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.keyboard.press("?");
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

      await page.getByRole("button", { name: "Add a site", exact: true }).click();
      const createSite = page.getByRole("button", { name: "Create site" });
      const createStyle = await createSite.evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
      });
      await page.getByRole("button", { name: /^Account:/ }).click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      const signIn = page.locator("header .dash-pill");
      await expect(signIn).toBeVisible();
      const pillStyle = await signIn.evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, color: s.color, radius: s.borderRadius };
      });
      expect(createStyle).toEqual(pillStyle);
    });
  });
}

const DATA_TOKENS = {
  light: {
    "--dash-surface": "rgb(255, 255, 255)",
    "--dash-data": "rgb(52, 81, 209)",
    "--dash-data-prev": "rgb(164, 177, 234)",
    "--dash-data-wash": "rgb(227, 231, 249)",
    "--dash-data-wash-2": "rgb(205, 212, 244)",
  },
  dark: {
    "--dash-surface": "rgb(29, 27, 24)",
    "--dash-data": "rgb(142, 164, 255)",
    "--dash-data-prev": "rgb(102, 114, 173)",
    "--dash-data-wash": "rgb(47, 53, 88)",
    "--dash-data-wash-2": "rgb(61, 69, 117)",
  },
} as const;

for (const theme of ["light", "dark"] as const) {
  test(`surface and data colour tokens (${theme} theme)`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), theme);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    // The build shortens a hex value, so a probe reads each token as a computed colour.
    const values = await page.evaluate((names) => {
      const probe = document.body.appendChild(document.createElement("i"));
      const read = names.map((name) => {
        probe.style.color = `var(${name})`;
        return [name, getComputedStyle(probe).color];
      });
      probe.remove();
      return Object.fromEntries(read);
    }, Object.keys(DATA_TOKENS[theme]));
    expect(values).toEqual(DATA_TOKENS[theme]);
  });
}
