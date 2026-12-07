import { expect, test } from "@playwright/test";

const CANISTER_ORIGIN = "http://localhost:4181";

test("opted-in clicks post outbound and download beacons", async ({ page, request }) => {
  const id = `auto-${crypto.randomUUID()}`;
  // The tracker skips webdriver sessions by default.
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
  await page.goto(`/auto-events?id=${id}`);
  await page.getByText("External documentation", { exact: true }).click();
  await page.getByRole("link", { name: "Download report" }).click();

  await expect
    .poll(async () => {
      const response = await request.get(`${CANISTER_ORIGIN}/log?id=${id}`);
      expect(response.ok()).toBe(true);
      const entries: { method: string; body: string }[] = await response.json();
      return entries.filter(({ method }) => method === "POST").map(({ body }) => body);
    })
    .toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^n=outbound&.*&v=docs\.example\.org$/),
        expect.stringMatching(/^n=download&.*&v=Report\+2026\.PDF$/),
      ]),
    );
});
