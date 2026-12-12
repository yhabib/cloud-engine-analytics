import { expect, test } from "./helpers.ts";

const SITE = "/site/?id=landing";
const IP_NOTE = "Countries come from the IP address. The IP address is not stored.";
const row = (key: string, views: number) => ({
  key,
  views,
  sessions: views,
  visitors: views,
});

test("with the IP table the countries come from the IP", async ({ page }) => {
  await page.addInitScript(
    (rows) => {
      localStorage.setItem("e2e-geo-version", "2026-11");
      localStorage.setItem("e2e-countries", JSON.stringify(rows));
    },
    [row("FR", 300), row("DE", 200), row("(none)", 50)],
  );
  await page.goto(SITE);

  await expect(page.getByText(IP_NOTE)).toBeVisible();
  const map = page.locator(".map");
  await expect(map.locator('.map-country--on[data-code="FR"]')).toHaveCount(1);
  await expect(map.locator('.map-country--on[data-code="DE"]')).toHaveCount(1);
  await expect(map.locator('.map-country--on[data-code="CH"]')).toHaveCount(0);

  const footerLink = page.locator("footer").getByRole("link", { name: "IP Geolocation by DB-IP" });
  await expect(footerLink).toHaveAttribute("href", "https://db-ip.com");
  await expect(footerLink).toHaveAttribute("target", "_blank");

  await page.getByRole("button", { name: /^All \d+ countries$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Countries" });
  const link = dialog.getByRole("link", { name: "IP Geolocation by DB-IP" });
  await expect(link).toHaveAttribute("href", "https://db-ip.com");
  await expect(link).toHaveAttribute("target", "_blank");
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.getByRole("tab", { name: "Countries", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  await expect(panel.locator(".ledger-row", { hasText: "Unknown" })).toHaveCount(1);
  await panel.getByRole("button", { name: "France", exact: true }).click();
  await expect(page).toHaveURL(/f\.country=FR/);
  await expect(page.getByRole("button", { name: "Remove filter Country France" })).toBeVisible();
});

test("without the IP table the countries come from the time zone", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByText("Approximate, from the time zone.")).toBeVisible();
  await expect(page.getByText("IP Geolocation by DB-IP")).toHaveCount(0);

  await page.getByRole("button", { name: /^All \d+ countries$/ }).click();
  await expect(page.getByRole("dialog", { name: "Countries" }).getByText("IP Geolocation by DB-IP")).toHaveCount(0);
  await page.getByRole("dialog", { name: "Countries" }).getByRole("button", { name: "Close" }).click();

  await page.getByRole("tab", { name: "Countries", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Countries", exact: true });
  await panel.getByRole("button", { name: "Switzerland", exact: true }).click();
  await expect(page).toHaveURL(/f\.timeZone=/);
  await expect(page).not.toHaveURL(/f\.country=/);
});
