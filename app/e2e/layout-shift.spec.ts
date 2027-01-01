import type { Page } from "@playwright/test";
import { expect, test } from "./helpers.ts";

// The answers of the canister and the code chunks arrive late and one by one. Nothing on the page may move for that.
const SLOW_MS = 300;
// No shift at all: a value above the noise of the measure fails.
const LIMIT = 0.0001;

type Shift = { value: number; time: number; input: boolean; moved: string[] };
declare global {
  interface Window {
    __shifts: Shift[];
    __lastChange: number;
  }
}

async function slowPage(page: Page, seed: Record<string, string> = {}, session: Record<string, string> = {}) {
  await page.addInitScript(
    ({ slow, seed, session }) => {
      localStorage.setItem("e2e-slow", String(slow));
      for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
      for (const [key, value] of Object.entries(session)) sessionStorage.setItem(key, value);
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
    { slow: SLOW_MS, seed, session },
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

async function expectNoShift(page: Page, limit = LIMIT) {
  const shifts = await page.evaluate(() => window.__shifts.filter((s) => !s.input));
  const total = shifts.reduce((sum, s) => sum + s.value, 0);
  expect(total, JSON.stringify(shifts, null, 1)).toBeLessThanOrEqual(limit);
}

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const GOALS = JSON.stringify({ landing: [{ name: "Signup", kind: { event: "signup" } }] });
// A visitor who was signed in at the last visit.
const BACK = { "signed-in": "1" };
// The same for a person who is not an owner: the header has no Settings link from the start.
const BACK_VIEWER = { ...BACK, viewer: "1" };

// Eight hosts: the Sources list has more rows than a panel keeps room for.
const MANY = JSON.stringify(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`site${i}.example`, 80 - i * 5])));

// limit: a small shift that stays, with its reason.
// session: what the tab keeps from its last load (sessionStorage).
const LOADS: {
  name: string;
  url: string;
  ready: string;
  seed: Record<string, string>;
  session?: Record<string, string>;
  limit?: number;
}[] = [
  { name: "site page", url: "/site/?id=landing", ready: ".ledger-row .ledger-key", seed: BACK },
  { name: "site page, 7 days", url: "/site/?id=landing&range=7d", ready: ".ledger-row .ledger-key", seed: BACK },
  {
    name: "site page, today",
    url: "/site/?id=landing&range=today",
    ready: ".ledger-row .ledger-key",
    seed: BACK,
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
  {
    name: "site page, Realtime",
    url: "/site/?id=landing&range=realtime",
    ready: ".ledger-row .ledger-key",
    seed: BACK,
  },
  {
    name: "site page, a filter",
    url: "/site/?id=landing&f.device=Mobile",
    ready: ".ledger-row .ledger-key",
    seed: BACK,
  },
  {
    name: "site page, a long list",
    url: "/site/?id=landing",
    ready: ".ledger-row .ledger-key",
    seed: { ...BACK, "e2e-referrers": MANY },
  },
  // The scale of the heat map comes with its code, at the right of the foot.
  { name: "site page, by hour", url: "/site/?id=landing&view=hours", ready: ".heat-grid", seed: BACK, limit: 0.001 },
  { name: "site page, no data yet", url: "/site/?id=beta", ready: "main", seed: { ...BACK, "e2e-ledger-sites": "1" } },
  { name: "site page, unknown site", url: "/site/?id=nope", ready: "main", seed: BACK },
  { name: "site page, private and signed out", url: "/site/?id=shop", ready: "main", seed: { "e2e-signed-out": "1" } },
  { name: "site page, an error", url: "/site/?id=landing", ready: "main", seed: { ...BACK, "e2e-fail-stats": "1" } },
  { name: "sites page", url: "/", ready: "[data-site-card]", seed: BACK },
  {
    name: "sites page, low memory",
    url: "/",
    ready: "[data-memory-warning]",
    seed: { ...BACK, "e2e-low-memory": "1" },
  },
  { name: "sites page, signed out", url: "/", ready: "[data-site-card]", seed: { "e2e-signed-out": "1" } },
  {
    name: "sites page, viewer",
    url: "/",
    ready: "[data-site-card]",
    seed: { ...BACK_VIEWER, "e2e-viewer": "landing" },
  },
  {
    name: "sites page, no owner yet, a reload",
    url: "/",
    ready: '[data-owner-setup="code"]',
    seed: { ...BACK, "e2e-no-owner": "1", "e2e-no-public-sites": "1" },
    session: { "no-access": "code" },
  },
  {
    name: "sites page, no access, a reload",
    url: "/",
    ready: '[data-owner-setup="invite"]',
    seed: { ...BACK_VIEWER, "e2e-viewer": "", "e2e-no-public-sites": "1" },
    session: { "no-access": "invite" },
  },
  {
    name: "sites page, an invite",
    url: "/#invite=00000000000000000000000000000001",
    ready: "[data-invite] .button--primary:not([aria-disabled])",
    seed: BACK,
  },
  {
    name: "settings page, no owner yet",
    url: "/settings/",
    ready: '[data-owner-setup="code"]',
    seed: { ...BACK, "e2e-no-owner": "1", "e2e-no-public-sites": "1" },
  },
  { name: "settings page", url: "/settings/", ready: "#canister-section", seed: BACK },
  {
    name: "settings page, 4 sites",
    url: "/settings/",
    ready: "#canister-section",
    seed: { ...BACK, "e2e-ledger-sites": "1" },
  },
  { name: "settings page, signed out", url: "/settings/", ready: "#gate p", seed: { "e2e-signed-out": "1" } },
];

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });

    for (const load of LOADS) {
      test(`${load.name}: nothing moves while it loads`, async ({ page }) => {
        await slowPage(page, load.seed, load.session);
        await page.goto(load.url);
        await expect(page.locator(load.ready).first()).toBeVisible();
        await quiet(page);
        await expectNoShift(page, load.limit);
      });
    }
  });
}

// The search and the sort show with four sites or more. The first load in a tab does not know the count: on a phone the
// tools come above the list, and it moves down one time. The next load knows the count.
// The row of a site with no page view holds the snippet. It is higher than the row that waits, so the footer moves.
const SNIPPET_LIMIT = 0.005;
for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });

    test("sites page, 4 sites: the list moves one time at most at the first load, and not at the next one", async ({
      page,
    }) => {
      await slowPage(page, { ...BACK, "e2e-ledger-sites": "1" });
      await page.goto("/");
      await expect(page.locator("[data-site-card]")).toHaveCount(4);
      await quiet(page);
      if (viewport.width >= 900) await expectNoShift(page, SNIPPET_LIMIT);
      const large = await page.evaluate(
        (limit) => window.__shifts.filter((s) => !s.input && s.value > limit).length,
        SNIPPET_LIMIT,
      );
      expect(large).toBeLessThanOrEqual(1);
      await page.reload();
      await expect(page.locator("[data-site-card]")).toHaveCount(4);
      await quiet(page);
      await expectNoShift(page, SNIPPET_LIMIT);
    });
  });
}

// A site with no data in the period before has no "What changed" strip and no change in its tiles. The frame of the
// first load cannot know: the tiles keep the room of the change line, and the lists move up one time, in one step
// with the answer. The next load knows the shape of the report, and nothing moves.
for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });

    test("a young site: the lists move one time at the first load, and nothing at the next one", async ({ page }) => {
      await slowPage(page, { "e2e-signed-out": "1", "e2e-first-day": "5" });
      await watchLoad(page);
      await page.goto("/site/?id=landing");
      await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
      await quiet(page);
      const first = await page.evaluate(() => ({
        shifts: window.__shifts.filter((s) => !s.input),
        under: window.__under,
        overview: window.__first.map((layout) =>
          layout
            .split("\n")
            .filter((line) => /^\.(overview|overview-view|overview-foot|plot-chart|metric-row > \*) \d/.test(line))
            .join("\n"),
        ),
      }));
      expect(first.shifts.length, JSON.stringify(first.shifts, null, 1)).toBeLessThanOrEqual(1);
      expect(first.under.length, first.under.join("\n\n")).toBeLessThanOrEqual(2);
      expect([...new Set(first.overview)].slice(1), "the overview keeps its layout").toEqual([]);
      await expect(page.getByText("No data in the period before")).toHaveCount(1);
      await expect
        .poll(() => page.evaluate(() => Object.values(sessionStorage).some((v) => JSON.parse(v).d?.movers === 0)))
        .toBe(true);
      await page.reload();
      await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
      await quiet(page);
      await expectNoShift(page);
      await expect(page.locator(".movers-slot")).toHaveCount(0);
      await expect(page.locator("#metrics")).toHaveClass(/metric-row--bare/);
    });
  });
}

// The first load, block by block. The layout-shift entries see only the first view, and a new element in the place of
// an old one is no shift for them. So the test reads the place and the size of each block on each frame, from the frame
// to the report.
// The two panels of the first view. The tabs of Pages are not in the list: its Engagement tab comes with the data, and
// the tabs before it move.
const TOP_PANELS = ":is(.ledger-section--sources, .ledger-section--pages)";
const FIRST_VIEW = [
  ".bar-in > *",
  ".overview",
  ".metric-row > *",
  ".overview-view",
  ".overview-view > *",
  ".plot-chart",
  ".heat",
  ".plot-axis",
  ".overview-foot",
  ".movers-slot",
  ".movers-title",
  TOP_PANELS,
  `${TOP_PANELS} .panel-head`,
  `${TOP_PANELS} .panel-title`,
  ".ledger-section--sources :is(.ledger-tab, .ledger-tabbtn)",
  `${TOP_PANELS} .ledger-colhead`,
];
const UNDER = [".ledger-grid > *", ".ledger-slot--conversions", ".shell-footer"];

declare global {
  interface Window {
    __first: string[];
    __under: string[];
  }
}

async function watchLoad(page: Page) {
  await page.addInitScript(
    ({ first, under }) => {
      window.__first = [];
      window.__under = [];
      // One line for each block that shows: the rule that finds it, and its place. A block with text has its text in
      // the line. A block with no text has its size: the width of a text can change with a link that comes beside it.
      const read = (selectors: string[]) =>
        selectors
          .flatMap((selector) =>
            [...document.querySelectorAll<HTMLElement>(selector)]
              .filter((el) => el.offsetParent !== null)
              .map((el) => {
                const box = el.getBoundingClientRect();
                const text = el.children.length === 0 && el.textContent;
                const end = text ? `"${text}"` : `${Math.round(box.width)}x${Math.round(box.height)}`;
                return `${selector} ${Math.round(box.left)},${Math.round(box.top + scrollY)} ${end}`;
              }),
          )
          .join("\n");
      const tick = () => {
        // The frame and the report both have the panels. Before them, the page has no layout to keep.
        if (document.querySelector(".ledger-grid")) {
          const a = read(first);
          if (window.__first.at(-1) !== a) window.__first.push(a);
          const b = read(under);
          if (window.__under.at(-1) !== b) window.__under.push(b);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { first: FIRST_VIEW, under: UNDER },
  );
}

const FRAMES: { name: string; url: string; ready: string }[] = [
  { name: "30 days", url: "/site/?id=landing", ready: "#plot" },
  { name: "7 days", url: "/site/?id=landing&range=7d", ready: "#plot" },
  { name: "Today", url: "/site/?id=landing&range=today", ready: "#plot" },
  { name: "Realtime", url: "/site/?id=landing&range=realtime", ready: "#plot" },
  { name: "by hour", url: "/site/?id=landing&view=hours", ready: ".heat-grid" },
  { name: "another site", url: "/site/?id=shop", ready: "#plot" },
];

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });

    for (const frame of FRAMES) {
      test(`the frame of ${frame.name} has the shape of the report`, async ({ page }) => {
        await slowPage(page, BACK);
        await watchLoad(page);
        await page.goto(frame.url);
        // The frame is on screen first, with the real heads.
        await expect(page.locator(".ledger-rows--frame").first()).toBeVisible();
        await expect(page.locator(".dash-frame .metric-label").first()).toHaveText(/^visitors$/i);
        await expect(page.locator(".ledger-grid .panel-title")).toHaveText([
          "Sources",
          "Pages",
          "Locations",
          "Devices",
        ]);
        await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
        await expect(page.locator(frame.ready)).toBeVisible();
        await quiet(page);
        const { first, under } = await page.evaluate(() => ({ first: window.__first, under: window.__under }));
        // The tiles, the chart, the strip, the first two panels and each panel head: one layout from the frame on.
        const frameLines = first[0].split("\n");
        const moved = first.slice(1).map((layout) => {
          const lines = layout.split("\n");
          return [
            ...frameLines.filter((line) => !lines.includes(line)).map((line) => `- ${line}`),
            ...lines.filter((line) => !frameLines.includes(line)).map((line) => `+ ${line}`),
          ].join("\n");
        });
        expect(moved.join("\n\n"), "the blocks of the first view that differ from the frame").toBe("");
        // A panel with a longer list grows, in one step with the answer.
        expect(under.length, under.join("\n\n")).toBeLessThanOrEqual(2);
      });
    }
  });
}

// A change by the visitor. The layout-shift entries after an input do not count, so the test reads the place and
// the height of each block on each frame.
const BLOCKS = ".overview, .movers-slot, .ledger-grid > *, .ledger-slot, .shell-footer";

declare global {
  interface Window {
    __layouts: string[];
    __stale?: string;
  }
}

async function watchBlocks(page: Page) {
  await page.evaluate((blocks) => {
    window.__layouts = [];
    window.__stale = undefined;
    const tick = () => {
      const layout = [...document.querySelectorAll(blocks)]
        .map((el) => {
          const box = el.getBoundingClientRect();
          return `${el.tagName.toLowerCase()}.${[...el.classList].join(".")} top ${Math.round(box.top + scrollY)} height ${Math.round(box.height)}`;
        })
        .join("\n");
      if (window.__layouts.at(-1) !== layout) window.__layouts.push(layout);
      if ([...document.querySelectorAll(".is-stale")].some((el) => el.checkVisibility())) window.__stale = layout;
      requestAnimationFrame(tick);
    };
    tick();
  }, BLOCKS);
}

// The last layout while the page waits for an answer. The wait is short, so a busy machine can miss it from outside.
async function staleLayout(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__stale), "the page shows that it waits").toBeDefined();
  return page.evaluate(() => window.__stale);
}

async function openSite(page: Page, url = "/site/?id=landing") {
  await page.addInitScript(() => localStorage.setItem("signed-in", "1"));
  await page.goto(url);
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  await expect(page.locator("#plot")).toBeVisible();
  await page.evaluate(() => {
    window.__lastChange = performance.now();
    new MutationObserver(() => {
      window.__lastChange = performance.now();
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await quiet(page);
  // From here each answer is slow.
  await page.evaluate((slow) => localStorage.setItem("e2e-slow", String(slow)), SLOW_MS);
}

// oneMove: the "What changed" strip leaves or comes with this change (Today, Realtime and no comparison have none), so
// the blocks move one time. atClick: they move with the key, before the answer, and not again when the answer arrives.
// A tab with a longer list, or the map, makes its panel grow one time, at the click.
const CHANGES: { name: string; act: (page: Page) => Promise<unknown>; oneMove?: boolean; atClick?: boolean }[] = [
  { name: "the range, to 7 days", act: (page) => page.keyboard.press("w") },
  { name: "the range, to 12 months", act: (page) => page.keyboard.press("y") },
  { name: "the range, to Today", act: (page) => page.keyboard.press("d"), oneMove: true, atClick: true },
  { name: "the range, to Realtime", act: (page) => page.keyboard.press("r"), oneMove: true, atClick: true },
  { name: "the metric", act: (page) => page.locator('[data-metric="views"]').click() },
  { name: "the comparison", act: (page) => page.keyboard.press("x"), oneMove: true, atClick: true },
  { name: "the chart view", act: (page) => page.getByRole("button", { name: "By hour" }).click() },
  { name: "a tab, to a list", act: (page) => page.getByRole("tab", { name: "Languages" }).click(), oneMove: true },
  { name: "a tab, to the map", act: (page) => page.getByRole("tab", { name: "Map" }).click(), oneMove: true },
];

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });

    for (const change of CHANGES) {
      test(`a change of ${change.name}: each block keeps its place`, async ({ page }) => {
        await openSite(page);
        await watchBlocks(page);
        await change.act(page);
        // The answer is not here yet, and the blocks have their last place already.
        const early = change.atClick
          ? await page.evaluate(
              () =>
                new Promise<string | undefined>((done) =>
                  requestAnimationFrame(() => requestAnimationFrame(() => done(window.__layouts.at(-1)))),
                ),
            )
          : undefined;
        await quiet(page);
        if (change.atClick) await staleLayout(page);
        const layouts = await page.evaluate(() => window.__layouts);
        if (change.atClick) expect(layouts.at(-1), "the layout right after the key").toBe(early);
        if (change.oneMove) expect(layouts.length, "one move at most").toBeLessThanOrEqual(2);
        else expect(layouts.slice(1), "the layouts after the first one").toEqual([]);
      });
    }

    test("from Today to 30 days: the strip takes its room at the key, before the answer", async ({ page }) => {
      await openSite(page, "/site/?id=landing&range=today");
      await expect(page.locator(".movers-slot")).toHaveCount(0);
      await watchBlocks(page);
      await page.keyboard.press("t");
      await expect(page.locator(".movers-slot .movers-title")).toBeVisible();
      await expect(page.locator("button.mover").first()).toBeVisible();
      await quiet(page);
      const early = await staleLayout(page);
      const layouts = await page.evaluate(() => window.__layouts);
      expect(layouts.length, "one move").toBe(2);
      expect(layouts.at(-1)).toBe(early);
    });

    test("a filter: the blocks move one time, at the click", async ({ page }) => {
      await openSite(page);
      await watchBlocks(page);
      await page.locator(".ledger-section--pages").getByRole("button", { name: "/docs/" }).click();
      await expect(page).toHaveURL(/f\.path=/);
      await quiet(page);
      expect(await page.evaluate(() => window.__layouts.length)).toBeLessThanOrEqual(2);
    });

    test("another site: the overview has the same place", async ({ page }) => {
      // The panels under it have the room that the data of each site needs.
      const overview = () => page.evaluate(() => window.__layouts.at(-1)?.split("\n")[0]);
      await openSite(page);
      await watchBlocks(page);
      const first = await overview();
      await openSite(page, "/site/?id=shop");
      await watchBlocks(page);
      expect(await overview()).toBe(first);
    });
  });
}

test("a panel has the height of its list, grows with a longer one, and then keeps the room", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const heights = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".ledger-grid > *")].map((el) => Math.round(el.getBoundingClientRect().height)),
    );
  await page.addInitScript((rows) => localStorage.setItem("e2e-referrers", rows), MANY);
  await openSite(page);
  const [sources, pages, places, devices] = await heights();
  expect(sources).toBe(pages);
  expect(places).toBe(devices);

  await page.getByRole("tab", { name: "Referrers" }).click();
  await expect(page.locator(".ledger-section--sources [role=tabpanel]:not([hidden]) .ledger-row")).toHaveCount(8);
  const grown = await heights();
  expect(grown[0]).toBeGreaterThan(sources);
  expect(grown).toEqual([grown[0], grown[0], places, devices]);

  // A shorter tab and a filter keep the room.
  await page.getByRole("tab", { name: "Channels" }).click();
  await quiet(page);
  expect(await heights()).toEqual(grown);
  await page.locator(".ledger-section--pages").getByRole("button", { name: "/docs/" }).click();
  await expect(page).toHaveURL(/f\.path=/);
  await quiet(page);
  expect(await heights()).toEqual(grown);
});

test("a change of range with a slow answer keeps the old data, dimmed, and shows the new range at once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSite(page);
  await page.evaluate(() => localStorage.setItem("e2e-slow", "1500"));
  const visitors = await page.locator('[data-metric="visitors"] .metric-num').textContent();
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await expect(page.getByRole("button", { name: "7 days", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(600);
  await expect(page.locator(".ledger-rows--frame")).toHaveCount(0);
  await expect(page.locator('[data-metric="visitors"] .metric-num')).toHaveText(visitors ?? "");
  await expect(page.locator(".metric-row")).toHaveClass(/is-stale/);
  await expect(page.locator("#report")).toHaveClass(/is-stale/);
  await expect(page.locator(".dash-live")).toBeVisible();
  await expect(page.locator(".is-stale")).toHaveCount(0, { timeout: 10_000 });
});

test("a failed load after the first one keeps the report and offers Retry", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSite(page);
  await watchBlocks(page);
  await page.evaluate(() => localStorage.setItem("e2e-fail-stats", "1"));
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  const failed = page.locator(".dash-failed");
  await expect(failed).toContainText("The new data did not load.");
  await expect(failed.getByText("stats unavailable")).toBeHidden();
  // The bar marks the range of the data that is on screen.
  await expect(page.getByRole("button", { name: "30 days", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  await expect(page.locator(".dashboard__state")).toHaveCount(0);
  await quiet(page);
  expect(await page.evaluate(() => window.__layouts.length), "no block moves").toBe(1);

  await failed.getByText("Details").click();
  await expect(failed.getByText("stats unavailable")).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("e2e-fail-stats"));
  await failed.getByRole("button", { name: "Retry" }).click();
  await expect(failed).toHaveCount(0);
  await expect(page.locator(".is-stale")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "7 days", exact: true })).toHaveAttribute("aria-pressed", "true");
});

// The shape memory (lib/shape.ts): the page keeps the sizes and the tab names of the last report, never a number.
const shapes = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith("shape:"))
      .map((key) => `${key} ${JSON.parse(sessionStorage.getItem(key) ?? "{}").p ? "private" : "public"}`),
  );
const WHOLE = [...FIRST_VIEW, ".ledger-section--pages .ledger-tab", ...UNDER];

for (const viewport of VIEWPORTS) {
  test(`${viewport.width} px: a reload shows a frame with the exact shape of the last report`, async ({ page }) => {
    await page.setViewportSize(viewport);
    // Each list is longer than the 3 rows of the default frame.
    await slowPage(page, { ...BACK, "e2e-more-pages": "12", "e2e-referrers": MANY });
    await page.addInitScript((whole) => {
      const read = () =>
        whole
          .flatMap((selector) =>
            [...document.querySelectorAll<HTMLElement>(selector)]
              .filter((el) => el.offsetParent !== null)
              .map((el) => {
                const box = el.getBoundingClientRect();
                const text = el.children.length === 0 && el.textContent;
                const end = text ? `"${text}"` : `${Math.round(box.width)}x${Math.round(box.height)}`;
                return `${selector} ${Math.round(box.left)},${Math.round(box.top + scrollY)} ${end}`;
              }),
          )
          .join("\n");
      window.__under = [];
      const tick = () => {
        if (document.querySelector(".ledger-grid")) {
          const now = read();
          if (window.__under.at(-1) !== now) window.__under.push(now);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, WHOLE);
    await page.goto("/site/?id=landing");
    await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
    await expect.poll(() => shapes(page)).toEqual(["shape:/site/?id=landing private"]);
    // The memory holds sizes, counts and tab names. No number of the report is in it.
    const stored = await page.evaluate(() => sessionStorage.getItem("shape:/site/?id=landing") ?? "");
    expect(Object.keys(JSON.parse(stored).d).sort()).toEqual([
      "conversions",
      "devices",
      "locations",
      "movers",
      "pages",
      "sources",
    ]);
    expect(stored).not.toMatch(/more-|example|\/pricing/);

    await page.reload();
    await expect(page.locator(".ledger-rows--frame").first()).toBeVisible();
    await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
    await quiet(page);
    const layouts = await page.evaluate(() => window.__under);
    const [frame, ...later] = layouts.map((layout) => layout.split("\n"));
    const moved = later.map((lines) =>
      [
        ...frame.filter((line) => !lines.includes(line)).map((line) => `- ${line}`),
        ...lines.filter((line) => !frame.includes(line)).map((line) => `+ ${line}`),
      ].join("\n"),
    );
    expect(moved.join("\n\n"), "the blocks that differ from the frame").toBe("");
    await expectNoShift(page);
  });
}

test("the shape memory of a private site ends at sign-out", async ({ page }) => {
  await page.goto("/site/?id=shop");
  await expect(page.locator(".ledger-row .ledger-key").first()).toBeVisible();
  await expect.poll(() => shapes(page)).toEqual(["shape:/site/?id=shop private"]);
  await page
    .locator("header.dash-top")
    .getByRole("button", { name: /^Account:/ })
    .click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.locator("header.dash-top").getByRole("button", { name: "Sign in", exact: true })).toHaveCount(1);
  expect(await shapes(page)).toEqual([]);
  // The report that leaves the screen writes nothing after the sign-out.
  await page.waitForTimeout(800);
  expect(await shapes(page)).toEqual([]);
});

const TALL = { h: 900, n: 9, tabs: ["Secret"], sel: 0 };
const entry = (p: string) => JSON.stringify({ w: 1440, p, d: { sources: TALL, pages: TALL } });

for (const who of ["a signed-out visitor", "another identity"]) {
  test(`${who} gets no shape that a signed-in visitor left in the tab`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const signedOut = who === "a signed-out visitor";
    await page.addInitScript(
      ({ value, signedOut }) => {
        // The flag of the last visit says "signed in" in both cases: the page learns the truth from the sign-in code.
        localStorage.setItem("signed-in", "1");
        if (signedOut) localStorage.setItem("e2e-signed-out", "1");
        localStorage.setItem("e2e-hold-stats", "1");
        if (!sessionStorage.getItem("seeded")) sessionStorage.setItem("shape:/site/?id=landing", value);
        sessionStorage.setItem("seeded", "1");
      },
      { value: entry("other-principal"), signedOut },
    );
    await page.goto("/site/?id=landing");
    // The frame has its default shape: the real tabs and 3 rows.
    const sources = page.locator(".ledger-section--sources");
    await expect(sources.locator(".ledger-rows--frame .ledger-row")).toHaveCount(3);
    await expect(sources.locator(".ledger-tab").first()).toHaveText("Channels");
    expect(await shapes(page)).toEqual([]);
  });
}

test("a shape from another version of the app does not break the frame", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("e2e-hold-stats", "1");
    sessionStorage.setItem(
      "shape:/site/?id=landing",
      JSON.stringify({ w: innerWidth, p: "", d: { sources: { h: "x", tabs: 4 }, pages: null, devices: [1] } }),
    );
    localStorage.setItem("e2e-signed-out", "1");
  });
  await page.goto("/site/?id=landing");
  await expect(page.locator(".ledger-section--sources .ledger-rows--frame .ledger-row")).toHaveCount(3);
  await expect(page.locator(".ledger-section--devices .ledger-tab").first()).toHaveText("Browsers");
});

test("a reload of the sites page shows one waiting row for each site of the last visit", async ({ page }) => {
  await slowPage(page, BACK);
  await page.goto("/");
  await expect(page.locator(".s-list:not([aria-busy]) .s-row").first()).toBeVisible();
  const count = await page.locator(".s-list .s-row:not(.s-row--add)").count();
  expect(count).toBeGreaterThan(1);
  await expect.poll(() => shapes(page)).toEqual(["shape:/ private"]);
  await page.reload();
  // Before the list of IDs arrives, the rows have no name.
  await expect(page.locator(".s-row.is-placeholder:not([data-site-placeholder])")).toHaveCount(count);
  await expect(page.locator(".s-list:not([aria-busy]) .s-row").first()).toBeVisible();
});

// The stored shape of a panel, for the address that has `part` in it.
const storedPanel = (page: Page, part: string, name: string) =>
  page.evaluate(
    ({ part, name }) => {
      const key = Object.keys(sessionStorage).find(
        (k) => k.startsWith("shape:") && (part ? k.includes(part) : !k.includes("range=")),
      );
      return key ? JSON.parse(sessionStorage.getItem(key) ?? "{}").d?.[name] : undefined;
    },
    { part, name },
  );

test("the shape memory keeps the natural height of a panel, not the room of a longer list before", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((many) => localStorage.setItem("e2e-referrers", many), MANY);
  await page.goto("/site/?id=landing");
  const sources = page.locator(".ledger-section--sources");
  await expect.poll(() => storedPanel(page, "", "sources")).toBeTruthy();
  // The Referrers tab has 8 rows: the two panels of the row keep its room.
  await sources.getByRole("tab", { name: "Referrers" }).click();
  await sources.getByRole("tab", { name: "Channels" }).click();
  const natural = (await storedPanel(page, "", "sources")).h;
  await page.keyboard.press("w");
  await expect(page).toHaveURL(/range=7d/);
  await expect.poll(() => storedPanel(page, "range=7d", "sources")).toBeTruthy();
  expect((await storedPanel(page, "range=7d", "sources")).h).toBeLessThanOrEqual(natural);
});

test("the shape memory does not keep a Conversions tab that the visitor chose", async ({ page }) => {
  await page.goto("/site/?id=landing");
  const conversions = page.locator(".ledger-section--conversions");
  await expect.poll(() => storedPanel(page, "", "conversions")).toBeTruthy();
  const before = await storedPanel(page, "", "conversions");
  await conversions.getByRole("tab", { name: "Notes" }).click();
  // A new range renders the report again, with Notes still shown.
  await page.keyboard.press("w");
  await expect(page).toHaveURL(/range=7d/);
  await expect.poll(() => storedPanel(page, "range=7d", "sources")).toBeTruthy();
  expect(await storedPanel(page, "range=7d", "conversions")).toBeUndefined();
  expect(await storedPanel(page, "", "conversions")).toEqual(before);
});

test("the measure for the shape memory does not move a page that is scrolled to its end", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((many) => localStorage.setItem("e2e-referrers", many), MANY);
  await page.goto("/site/?id=landing");
  const sources = page.locator(".ledger-section--sources");
  await expect.poll(() => storedPanel(page, "", "sources")).toBeTruthy();
  // The two panels of the first row keep the room of the 8 referrers.
  await sources.getByRole("tab", { name: "Referrers" }).click();
  await sources.getByRole("tab", { name: "Channels" }).click();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const end = await page.evaluate(() => scrollY);
  expect(end).toBeGreaterThan(0);
  await page.keyboard.press("w");
  await expect.poll(() => storedPanel(page, "range=7d", "sources")).toBeTruthy();
  expect(await page.evaluate(() => scrollY)).toBe(end);
});

test("the shape memory keeps no panel of the grid while a chosen tab can stretch it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/site/?id=landing");
  await expect.poll(() => storedPanel(page, "", "devices")).toBeTruthy();
  const before = await storedPanel(page, "", "devices");
  // The map is higher than the list of Devices beside it.
  await page.locator(".ledger-section--locations").getByRole("tab", { name: "Map" }).click();
  await page.keyboard.press("w");
  await expect.poll(() => storedPanel(page, "range=7d", "conversions")).toBeTruthy();
  expect(await storedPanel(page, "range=7d", "devices")).toBeUndefined();
  expect(await storedPanel(page, "", "devices")).toEqual(before);
});

test("the shape memory does not keep Conversions while an event is open", async ({ page }) => {
  await page.goto("/site/?id=landing");
  await expect.poll(() => storedPanel(page, "", "conversions")).toBeTruthy();
  const before = await storedPanel(page, "", "conversions");
  const events = page.locator(".ledger-section--conversions");
  await events.getByRole("tab", { name: "Events" }).click();
  await events.getByRole("button", { name: "Select signup", exact: true }).click();
  await expect(page.locator(".ledger-section--event-props")).toBeVisible();
  // The report renders again for the open event. The shape of the address stays as it was.
  await page.waitForTimeout(800);
  expect(await storedPanel(page, "", "conversions")).toEqual(before);
});
