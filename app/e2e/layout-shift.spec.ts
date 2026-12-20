import type { Page } from "@playwright/test";
import { expect, test } from "./helpers.ts";

// The answers of the canister and the code chunks arrive late and one by one. Nothing on the page may move for that.
const SLOW_MS = 300;
const LIMIT = 0.01;

type Shift = { value: number; time: number; input: boolean; moved: string[] };
declare global {
  interface Window {
    __shifts: Shift[];
    __lastChange: number;
  }
}

async function slowPage(page: Page, seed: Record<string, string> = {}) {
  await page.addInitScript(
    ({ slow, seed }) => {
      localStorage.setItem("e2e-slow", String(slow));
      for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
      window.__shifts = [];
      window.__lastChange = performance.now();
      const name = (node: Node | null): string => {
        if (!(node instanceof Element)) return node?.parentElement ? `text in ${name(node.parentElement)}` : "?";
        const cls =
          typeof node.className === "string" && node.className ? `.${node.className.split(/\s+/).join(".")}` : "";
        return `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${cls}`;
      };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as {
          value: number;
          startTime: number;
          hadRecentInput: boolean;
          sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
        }[]) {
          window.__shifts.push({
            value: entry.value,
            time: Math.round(entry.startTime),
            input: entry.hadRecentInput,
            moved: entry.sources.map(
              (s) =>
                `${name(s.node)} ${Math.round(s.previousRect.x)},${Math.round(s.previousRect.y)} ${Math.round(s.previousRect.width)}x${Math.round(s.previousRect.height)} -> ${Math.round(s.currentRect.x)},${Math.round(s.currentRect.y)} ${Math.round(s.currentRect.width)}x${Math.round(s.currentRect.height)}`,
            ),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
      new MutationObserver(() => {
        window.__lastChange = performance.now();
      }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    },
    { slow: SLOW_MS, seed },
  );
  // Each script arrives late, so a lazy chunk comes well after the page that asks for it.
  await page.route("**/assets/*.js", async (route) => {
    await new Promise((done) => setTimeout(done, SLOW_MS));
    await route.continue();
  });
}

// The page is quiet when the DOM did not change for a while.
async function quiet(page: Page) {
  await page.waitForFunction((ms) => performance.now() - window.__lastChange > ms, SLOW_MS * 4);
}

async function expectNoShift(page: Page) {
  const shifts = await page.evaluate(() => window.__shifts.filter((s) => !s.input));
  const total = shifts.reduce((sum, s) => sum + s.value, 0);
  expect(total, JSON.stringify(shifts, null, 1)).toBeLessThanOrEqual(LIMIT);
}

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const GOALS = JSON.stringify({ landing: [{ name: "Signup", kind: { event: "signup" } }] });
// A visitor who was signed in at the last visit.
const BACK = { "signed-in": "1" };

const LOADS: { name: string; url: string; ready: string; seed: Record<string, string>; wideOnly?: boolean }[] = [
  { name: "site page", url: "/site/?id=landing", ready: ".ledger-row .ledger-key", seed: BACK },
  { name: "site page, 7 days", url: "/site/?id=landing&range=7d", ready: ".ledger-row .ledger-key", seed: BACK },
  // On a phone the foot of the chart has more lines for Today than its frame.
  {
    name: "site page, today",
    url: "/site/?id=landing&range=today",
    ready: ".ledger-row .ledger-key",
    seed: BACK,
    wideOnly: true,
  },
  {
    name: "site page with goals",
    url: "/site/?id=landing",
    ready: ".ledger-row .ledger-key",
    seed: { ...BACK, "e2e-goals": GOALS },
  },
  {
    name: "site page, low memory",
    url: "/site/?id=landing",
    ready: "[data-memory-warning]",
    seed: { ...BACK, "e2e-low-memory": "1" },
  },
  {
    name: "site page, signed out",
    url: "/site/?id=landing",
    ready: ".ledger-row .ledger-key",
    seed: { "e2e-signed-out": "1" },
  },
  {
    name: "site page, no rows",
    url: "/site/?id=landing",
    ready: ".panel-empty",
    seed: { ...BACK, "e2e-empty-stats": "1" },
  },
  { name: "sites page", url: "/", ready: "[data-site-card]", seed: BACK },
  { name: "sites page, 4 sites", url: "/", ready: "[data-site-card]", seed: { ...BACK, "e2e-ledger-sites": "1" } },
  {
    name: "sites page, low memory",
    url: "/",
    ready: "[data-memory-warning]",
    seed: { ...BACK, "e2e-low-memory": "1" },
  },
  { name: "sites page, signed out", url: "/", ready: "[data-site-card]", seed: { "e2e-signed-out": "1" } },
  { name: "sites page, viewer", url: "/", ready: "[data-site-card]", seed: { ...BACK, "e2e-viewer": "landing" } },
];

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });

    for (const load of LOADS) {
      if (load.wideOnly && viewport.width < 900) continue;
      test(`${load.name}: nothing moves while it loads`, async ({ page }) => {
        await slowPage(page, load.seed);
        await page.goto(load.url);
        await expect(page.locator(load.ready).first()).toBeVisible();
        await quiet(page);
        await expectNoShift(page);
      });
    }
  });
}
