import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const CANISTER_ORIGIN = "http://localhost:4181";

async function open(page: Page, script: string) {
  const id = `eng-${crypto.randomUUID()}`;
  // The tracker skips webdriver sessions by default.
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
  await page.goto(`/engagement?id=${id}&script=${script}`);
  return id;
}

async function beacons(request: APIRequestContext, id: string) {
  const entries: { method: string; body: string; contentType: string }[] = await (
    await request.get(`${CANISTER_ORIGIN}/log?id=${id}`)
  ).json();
  return entries.filter(({ method }) => method === "POST");
}
const names = async (request: APIRequestContext, id: string) =>
  (await beacons(request, id)).map(({ body }) => new URLSearchParams(body).get("n") || "view").sort();

test("tracker.auto.js sends one engagement beacon for each page view", async ({ page, request }) => {
  const id = await open(page, "tracker.auto.js");
  await expect.poll(() => names(request, id)).toEqual(["view"]);
  await page.evaluate(() => scrollTo(0, innerHeight));
  await page.waitForFunction(() => scrollY > 0);
  await page.waitForTimeout(1100);
  await page.evaluate(() => scrollTo(0, 0));
  // A route change ends the first page view.
  await page.getByRole("button", { name: "Next" }).click();
  await expect.poll(() => names(request, id)).toEqual(["engagement", "view", "view"]);
  // Leaving the page ends the second one.
  await page.goto("/health");
  await expect.poll(() => names(request, id)).toEqual(["engagement", "engagement", "view", "view"]);

  const rows = (await beacons(request, id)).filter(({ body }) => body.startsWith("n=engagement&"));
  const first = new URLSearchParams(rows.find(({ body }) => !body.includes("next"))?.body);
  expect(first.get("p")).toBe("/engagement");
  expect(Number(first.get("e"))).toBeGreaterThanOrEqual(1);
  expect(Number(first.get("d"))).toBe(50);
  expect(first.get("i")).toBe("1");
  const second = new URLSearchParams(rows.find(({ body }) => body.includes("next"))?.body);
  expect([second.get("p"), second.get("d")]).toEqual(["/engagement/next", "25"]);
  // A simple request: no CORS preflight.
  for (const row of rows) expect(row.contentType).toMatch(/^text\/plain/);
});

test("a router that shows the next page before the route change does not change the depth", async ({
  page,
  request,
}) => {
  const id = await open(page, "tracker.auto.js");
  await expect.poll(() => names(request, id)).toEqual(["view"]);
  await page.getByRole("button", { name: "Short" }).click();
  await expect.poll(() => names(request, id)).toEqual(["engagement", "view", "view"]);
  await page.goto("/health");
  await expect.poll(() => names(request, id)).toEqual(["engagement", "engagement", "view", "view"]);
  const depths = (await beacons(request, id))
    .map(({ body }) => new URLSearchParams(body))
    .filter((b) => b.get("n") === "engagement")
    .map((b) => `${b.get("p")} ${b.get("d")}`);
  expect(depths.sort()).toEqual(["/engagement 25", "/engagement/short 100"]);
});

test("content that loads late in a new body counts for the page height, with no scroll", async ({ page, request }) => {
  const id = await open(page, "tracker.auto.js");
  await page.getByRole("button", { name: "New body" }).click();
  // After the timer of the page view: only the observer can see the new height.
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Longer" }).click();
  await page.waitForTimeout(100);
  await page.getByRole("button", { name: "Next" }).click();
  await expect.poll(() => names(request, id)).toEqual(["engagement", "engagement", "view", "view", "view"]);
  const body = (await beacons(request, id)).find((b) => b.body.startsWith("n=engagement&p=%2Fengagement%2Fnew&"))?.body;
  expect(new URLSearchParams(body).get("d")).toBe("10");
});

test("the engagement code writes nothing to the browser", async ({ page, context, request }) => {
  const id = await open(page, "tracker.auto.js");
  await page.getByRole("button", { name: "Next" }).click();
  await expect.poll(() => names(request, id)).toContain("engagement");
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, ""]);
  expect(await context.cookies()).toEqual([]);
});

test("tracker.js sends no engagement beacon", async ({ page, request }) => {
  const id = await open(page, "tracker.js");
  await page.getByRole("button", { name: "Next" }).click();
  await page.goto("/health");
  await expect.poll(() => names(request, id)).toEqual(["view", "view"]);
  await page.waitForTimeout(300);
  expect(await names(request, id)).toEqual(["view", "view"]);
});
