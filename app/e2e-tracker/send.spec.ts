import { expect, test } from "@playwright/test";

type RecordedRequest = {
  method: string;
  url: string;
  origin: string | null;
  contentType: string | null;
  referer: string | null;
  body: string;
};

const PROBE_ORIGIN = "http://127.0.0.1:4180";
const CANISTER_ORIGIN = "http://localhost:4181";
// encode(beacon) of the beacon in renderSendHtml (server.mjs).
const EXPECTED_BODY = "n=&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich";

async function readLog(id: string): Promise<RecordedRequest[]> {
  const res = await fetch(`${CANISTER_ORIGIN}/log?id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`GET /log?id=${id} failed with HTTP ${res.status}`);
  return (await res.json()) as RecordedRequest[];
}

test("send under no-referrer posts once with the page origin and no preflight", async ({ page }, testInfo) => {
  const id = `send-${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await page.goto(`/send?id=${encodeURIComponent(id)}`);
  expect(await page.evaluate(() => (window as unknown as { sendResult: boolean }).sendResult)).toBe(true);

  await expect
    .poll(async () => (await readLog(id)).filter((e) => e.method === "POST").length, { timeout: 5000 })
    .toBeGreaterThan(0);
  // Wait a bit more to catch a duplicate (for example a sendBeacon fallback after fetch).
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const requests = await readLog(id);
  const posts = requests.filter((e) => e.method === "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.url).toBe(`/e?site=s&id=${encodeURIComponent(id)}`);
  expect(posts[0]?.body).toBe(EXPECTED_BODY);
  expect(posts[0]?.origin).toBe(PROBE_ORIGIN);
  expect(requests.some((e) => e.method === "OPTIONS")).toBe(false);
});
