import { expect, test } from "./helpers.ts";

test("an owner sees the country table as None with a hint and docs link", async ({ page }) => {
  await page.goto("/");
  const status = page.locator("[data-canister-status]");
  await expect(status).toBeVisible();
  const geo = status.locator("[data-geo-table]");
  await expect(geo).toContainText("Country table");
  await expect(geo).toContainText("None");
  await expect(geo.locator("[data-geo-notice]")).toContainText("No country table: countries come from the time zone.");
  await expect(geo.getByRole("link", { name: "How to update" })).toHaveAttribute("href", /#countries-from-ip$/);
});
