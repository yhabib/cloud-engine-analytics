import { readFileSync } from "node:fs";
import { expect, test } from "./helpers.ts";

const { version } = JSON.parse(readFileSync(new URL("../../tracker/package.json", import.meta.url), "utf8"));

for (const path of ["/", "/site/?id=landing", "/settings/"]) {
  test(`${path} shows the app and backend versions in the footer`, async ({ page }) => {
    await page.goto(path);
    const versions = page.locator("footer [data-versions]");
    await expect(versions).toBeVisible();
    await expect(versions).toHaveText(`App ${version} · Backend 0.1.0`);
  });
}
