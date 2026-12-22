import { expect, test } from "@playwright/test";

type BrowserName = "chromium" | "firefox" | "webkit";
type Policy = "no-referrer" | "same-origin" | "none";
type Kind = "beacon" | "fetch";

type RecordedRequest = {
  method: string;
  url: string;
  origin: string | null;
  contentType: string | null;
  referer: string | null;
};

const PROBE_ORIGIN = "http://127.0.0.1:4180";
const CANISTER_ORIGIN = "http://localhost:4181";
const POLICIES: Policy[] = ["no-referrer", "same-origin", "none"];
const KINDS: Kind[] = ["beacon", "fetch"];

// Observed in Playwright 1.66.0 (Chromium 160.0.8195.19, Firefox 162.0, WebKit 27.2).
// Proves that navigator.sendBeacon (no-cors POST with a string body) sends `Origin: null`
// under `no-referrer` and cross-origin `same-origin` in Firefox and WebKit, whereas
// `fetch` with `mode: "cors"` always sends the real page origin with no OPTIONS preflight.
const EXPECTED_ORIGIN: Record<BrowserName, Record<Policy, Record<Kind, string>>> = {
  chromium: {
    "no-referrer": { beacon: PROBE_ORIGIN, fetch: PROBE_ORIGIN },
    "same-origin": { beacon: PROBE_ORIGIN, fetch: PROBE_ORIGIN },
    none: { beacon: PROBE_ORIGIN, fetch: PROBE_ORIGIN },
  },
  firefox: {
    "no-referrer": { beacon: "null", fetch: PROBE_ORIGIN },
    "same-origin": { beacon: "null", fetch: PROBE_ORIGIN },
    none: { beacon: PROBE_ORIGIN, fetch: PROBE_ORIGIN },
  },
  webkit: {
    "no-referrer": { beacon: "null", fetch: PROBE_ORIGIN },
    "same-origin": { beacon: "null", fetch: PROBE_ORIGIN },
    none: { beacon: PROBE_ORIGIN, fetch: PROBE_ORIGIN },
  },
};

function asBrowserName(name: string): BrowserName {
  if (name === "chromium" || name === "firefox" || name === "webkit") return name;
  throw new Error(`Unexpected Playwright project name: ${name}`);
}

async function waitForPost(id: string, timeoutMs = 5000): Promise<RecordedRequest[]> {
  const deadline = Date.now() + timeoutMs;
  let last: RecordedRequest[] = [];
  while (Date.now() < deadline) {
    const res = await fetch(`${CANISTER_ORIGIN}/log?id=${encodeURIComponent(id)}`);
    if (!res.ok) {
      throw new Error(`GET /log?id=${id} failed with HTTP ${res.status}`);
    }
    last = (await res.json()) as RecordedRequest[];
    if (last.some((entry) => entry.method === "POST")) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for POST request for id=${id}; saw: ${JSON.stringify(last)}`);
}

for (const policy of POLICIES) {
  for (const kind of KINDS) {
    test(`policy=${policy} kind=${kind}`, async ({ page }, testInfo) => {
      const browserName = asBrowserName(testInfo.project.name);
      const id = `${browserName}-${policy}-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      await page.goto(`/probe?policy=${policy}&kind=${kind}&id=${encodeURIComponent(id)}`);
      const requests = await waitForPost(id);
      const post = requests.find((entry) => entry.method === "POST");

      expect(post, "POST request should be recorded").toBeDefined();
      expect(post?.origin).toBe(EXPECTED_ORIGIN[browserName][policy][kind]);
      if (kind === "fetch") {
        expect(requests.some((entry) => entry.method === "OPTIONS")).toBe(false);
      }
    });
  }
}
