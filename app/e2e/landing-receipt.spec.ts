import { expect, test } from "@playwright/test";

const base = "http://127.0.0.1:4174";

test.describe("with a browser of its own", () => {
  test.use({ locale: "de-CH", timezoneId: "Pacific/Auckland" });

  test("the receipt shows the values of this browser", async ({ page }) => {
    await page.goto(`${base}/`);
    await expect(page.locator("#receipt-time")).toHaveText(/^\d\d:\d\d$/);
    await expect(page.locator("#receipt-lang")).toHaveText("de-CH");
    await expect(page.locator("#receipt-tz")).toHaveText("Pacific/Auckland");
    await expect(page.locator("#receipt-page")).toHaveText("/");
    await expect(page.locator("#receipt-ref")).toHaveText("(direct)");
    await expect(page.locator("#receipt-device")).not.toHaveText("-");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the neutral values show", async ({ page }) => {
    await page.goto(`${base}/`);
    await expect(page.locator("#receipt-page")).toHaveText("/");
    await expect(page.locator("#receipt-ref")).toHaveText("(direct)");
    for (const id of ["time", "lang", "tz", "device", "browser", "os"]) {
      await expect(page.locator(`#receipt-${id}`)).toHaveText("-");
    }
  });
});
