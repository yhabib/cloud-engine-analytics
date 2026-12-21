import { expect, step, test } from "./helpers.ts";

// Fails on any CSP violation seen in the page, while the headers of _headers are served.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} blocked ${e.blockedURI}`);
    });
  });
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) throw new Error(`CSP console message: ${m.text()}`);
  });
});

async function noViolations(page: import("@playwright/test").Page) {
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
}

test("the response of / carries the security headers", async ({ page }) => {
  const response = await page.goto("/");
  const headers = response!.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  const csp = headers["content-security-policy"];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(headers["cache-control"]).toBe("no-cache");
});

test("the tracker files carry one cache rule of one day", async ({ request }) => {
  for (const file of ["/tracker.js", "/tracker.auto.js"]) {
    const response = await request.get(file);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("public, max-age=86400, stale-while-revalidate=604800");
  }
});

test("sign-in, dashboard, site page with map and settings run under the CSP", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("e2e-signed-out", "1"));
  await step(page, "sites dashboard", async () => {
    await page.goto("/");
    await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
    await noViolations(page);
  });
  await step(page, "sign in", async () => {
    await page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
    await noViolations(page);
  });
  await step(page, "site page with the map", async () => {
    await page.goto("/site/?id=landing");
    await page.getByRole("tab", { name: "Map", exact: true }).click();
    await expect(page.getByRole("group", { name: /Map of visitors by country/ })).toBeVisible();
    await expect(page.locator(".map-country--on").first()).toBeVisible();
    await noViolations(page);
  });
  await step(page, "settings", async () => {
    await page.goto("/settings/");
    await expect(page.locator("main")).toBeVisible();
    await noViolations(page);
  });
});
