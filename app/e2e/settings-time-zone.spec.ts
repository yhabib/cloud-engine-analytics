import { expect, step, test } from "./helpers.ts";

const YEAR_MS = 365.25 * 24 * 3600 * 1000;
const CONFIRM =
  "The days of this site are counted in the new time zone from the next midnight. The days before stay in UTC.";

type Call = {
  site: string;
  zone: string;
  offsets: { from: number; minutes: number }[];
};
const calls = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __e2eTimeZoneCalls: Call[] }).__e2eTimeZoneCalls);

test("settings: set the time zone of a site", async ({ page }) => {
  await page.goto("/settings/");
  const row = page.locator("#sites-section").getByRole("row", { name: /shop/ });

  await step(page, "a site of the fixture shows UTC", async () => {
    await expect(row.getByText("UTC", { exact: true })).toBeVisible();
  });

  const dialog = page.getByRole("dialog", { name: "Time zone of shop" });
  await step(page, "open the control, search and choose a zone", async () => {
    await row.getByRole("button", { name: "Change time zone" }).click();
    await expect(dialog.getByRole("button", { name: /Use this browser's zone: / })).toBeVisible();
    await dialog.getByLabel("Search time zones").fill("zurich");
    await dialog.getByRole("option", { name: "Europe/Zurich" }).click();
    await expect(dialog.getByText("Selected:")).toContainText("Europe/Zurich");
  });

  await step(page, "Save shows the confirm text and Cancel writes nothing", async () => {
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText(CONFIRM, { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByText("UTC", { exact: true })).toBeVisible();
    expect(await calls(page)).toHaveLength(0);
  });

  await step(page, "Save and confirm shows the notice and the new zone", async () => {
    await row.getByRole("button", { name: "Change time zone" }).click();
    await dialog.getByLabel("Search time zones").fill("zurich");
    await dialog.getByRole("option", { name: "Europe/Zurich" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("status")).toHaveText("Time zone of shop saved.");
    await expect(dialog).toBeHidden();
    await expect(row.getByText(/^Europe\/Zurich \(UTC\+0[12]:00\)$/)).toBeVisible();
    expect(await calls(page)).toHaveLength(1);
  });
});

test("settings: an old table is sent again on open, a fresh one is not", async ({ page }) => {
  const entry = (setAt: number) => ({
    zone: "Europe/Zurich",
    offsets: [{ from: 0, minutes: 60 }],
    setAt,
  });
  await page.addInitScript(
    ([old, fresh]) => localStorage.setItem("e2e-time-zones", JSON.stringify({ shop: old, landing: fresh })),
    [entry(Date.now() - 6 * YEAR_MS), entry(Date.now())] as const,
  );
  await page.goto("/settings/");
  await expect(
    page
      .locator("#sites-section")
      .getByText(/Europe\/Zurich/)
      .first(),
  ).toBeVisible();
  await expect.poll(async () => (await calls(page)).length).toBe(1);
  const [call] = await calls(page);
  expect(call?.site).toBe("shop");
  expect(call?.zone).toBe("Europe/Zurich");
  expect(Math.abs((call?.offsets[0]?.from ?? 0) - Date.now() / 1000)).toBeLessThan(2 * 3600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await calls(page)).toHaveLength(1);
});
