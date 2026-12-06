import { expect, expect404, test } from "./helpers.ts";

const PAGES: Array<{ path: string; ready: (page: import("@playwright/test").Page) => Promise<void>; is404?: boolean }> =
  [
    {
      path: "/",
      ready: async (page) => {
        await expect(page.getByRole("link", { name: "landing" })).toBeVisible();
      },
    },
    {
      path: "/site/?id=landing",
      ready: async (page) => {
        await expect(page.getByRole("button", { name: /last 30 days/i })).toBeVisible();
      },
    },
    {
      path: "/settings/",
      ready: async (page) => {
        await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
      },
    },
    {
      path: "/sites/",
      ready: async (page) => {
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole("link", { name: "landing" })).toBeVisible();
      },
    },
    {
      path: "/no/such/page",
      is404: true,
      ready: async (page) => {
        await expect(
          page.getByRole("main").getByRole("paragraph").filter({ hasText: "This page does not exist." }),
        ).toBeVisible();
      },
    },
  ];

for (const entry of PAGES) {
  test(`internal links on ${entry.path} answer 200`, async ({ page, request, baseURL }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
    const url = new URL(entry.path, origin).href;
    if (entry.is404) expect404(page, url);

    const res = await page.goto(url);
    expect(res?.status()).toBe(entry.is404 ? 404 : 200);
    await entry.ready(page);

    const hrefs = await page.evaluate(() =>
      [...document.querySelectorAll("a[href]")]
        .map((a) => a.getAttribute("href") ?? "")
        .filter((href) => href.length > 0 && !href.startsWith("#")),
    );
    expect(hrefs.length).toBeGreaterThan(0);

    const checked = new Set<string>();
    for (const href of hrefs) {
      const target = new URL(href, page.url());
      if (target.origin !== origin) continue;
      target.hash = "";
      if (checked.has(target.href)) continue;
      checked.add(target.href);

      const response = await request.get(target.href);
      expect(response.status(), `${entry.path} -> ${href} (${target.href})`).toBe(200);
    }
    expect(checked.size).toBeGreaterThan(0);
  });
}
