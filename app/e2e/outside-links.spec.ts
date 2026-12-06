import { expect, expect404, test } from "./helpers.ts";

const PAGES: Array<{
  path: string;
  ready: (page: import("@playwright/test").Page) => Promise<void>;
  is404?: boolean;
}> = [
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
  test(`links to other hosts open in a new tab on ${entry.path}`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
    const url = new URL(entry.path, origin).href;
    if (entry.is404) expect404(page, url);

    await page.goto(url);
    await entry.ready(page);

    const links = await page.evaluate(() =>
      [...document.querySelectorAll("a[href]")].map((a) => ({
        href: a.getAttribute("href") ?? "",
        target: a.getAttribute("target"),
        rel: a.getAttribute("rel"),
      })),
    );
    const pageHost = new URL(page.url()).host;

    let outside = 0;
    for (const link of links) {
      const u = new URL(link.href, page.url());
      const label = `${entry.path} -> ${link.href}`;
      if (u.host !== pageHost && (u.protocol === "http:" || u.protocol === "https:")) {
        outside++;
        expect(link.target, label).toBe("_blank");
        expect((link.rel ?? "").split(/\s+/), label).toContain("noopener");
      } else {
        expect(link.target, label).toBeNull();
      }
    }
    expect(outside).toBeGreaterThan(0);
  });
}
