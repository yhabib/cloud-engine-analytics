import test from "node:test";
import assert from "node:assert/strict";
import { loadPreview } from "./load.ts";
import type { PreviewDeps, PreviewElement } from "./load.ts";
import type { PanelStats } from "./render.ts";

const ID = "aaaaa-bbbbb-ccccc-ddddd-cai";
const stats = (visitors: number) => ({
  from: 71,
  to: 100,
  total: { views: 5, sessions: 2, visitors, bounces: 1 },
  days: [{ day: 100, views: 5, sessions: 2, visitors, bounces: 1 }],
});

function setup(canister: string, site: string, impl: () => Promise<PanelStats>) {
  const el: PreviewElement = { dataset: { canister, site }, innerHTML: "<p>frame</p>" };
  const calls: { create: { canisterId: string }[]; stats: [string, number, number][] } = { create: [], stats: [] };
  const createClient: PreviewDeps["createClient"] = (o) => (
    calls.create.push(o), { stats: async (...a) => (calls.stats.push(a), impl()) }
  );
  const deps: PreviewDeps = { createClient, todayDay: () => 100 };
  return { el, calls, deps };
}

test("loads the last 30 days and shows them", async () => {
  const t = setup(ID, "landing", async () => stats(1225));
  await loadPreview(t.el, t.deps);
  assert.deepEqual(t.calls.create, [{ canisterId: ID }]);
  assert.deepEqual(t.calls.stats, [["landing", 71, 100]]);
  assert.match(t.el.innerHTML, /<span>Visitors<\/span><strong>1,225<\/strong>/);
  assert.match(t.el.innerHTML, /<path class="land-panel-line|class="land-panel-dot/);
  assert.match(t.el.innerHTML, /data-range="30d" aria-pressed="true"/);
  assert.match(t.el.innerHTML, /data-metric="visitors" aria-pressed="true"/);
});

test("calls onReady with the stats and the you state on success only", async () => {
  const ok = setup(ID, "landing", async () => stats(3));
  const seen: [PanelStats, boolean][] = [];
  await loadPreview(ok.el, { ...ok.deps, hostname: "analytics.example.com", onReady: (s, you) => seen.push([s, you]) });
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0].total?.visitors, 3);
  assert.equal(seen[0][1], true);
  const bad = setup(ID, "landing", async () => {
    throw new Error("x");
  });
  await loadPreview(bad.el, { ...bad.deps, onReady: (s, you) => seen.push([s, you]) });
  assert.equal(seen.length, 1);
});

const youIn = async (extra: Partial<PreviewDeps>, visitors = 4) => {
  const t = setup(ID, "landing", async () => stats(visitors));
  await loadPreview(t.el, { ...t.deps, hostname: "analytics.example.com", ...extra });
  return t.el.innerHTML.includes("land-panel-you");
};

test("the you label follows the deps", async () => {
  assert.equal(await youIn({}), true);
  assert.equal(await youIn({ webdriver: true }), false);
  assert.equal(await youIn({ readIgnore: () => "true" }), false);
  assert.equal(await youIn({ readIgnore: () => "no" }), true);
  assert.equal(await youIn({ hostname: "localhost" }), false);
  assert.equal(
    await youIn({
      readIgnore: () => {
        throw new Error("storage");
      },
    }),
    true,
  );
});

test("no you label when today has no visitors", async () => {
  const t = setup(ID, "landing", async () => ({
    ...stats(4),
    days: [{ day: 99, views: 1, sessions: 1, visitors: 4, bounces: 0 }],
  }));
  await loadPreview(t.el, { ...t.deps, hostname: "analytics.example.com" });
  assert.match(t.el.innerHTML, /<strong>4<\/strong>/);
  assert.ok(!t.el.innerHTML.includes("land-panel-you"));
});

const failed = /<span class="land-panel-live">The numbers of this page are not available now\.<\/span>/;

test("shows the frame with a note when stats rejects", async () => {
  const t = setup(ID, "landing", async () => {
    throw new Error("x");
  });
  await loadPreview(t.el, t.deps);
  assert.match(t.el.innerHTML, failed);
  assert.match(t.el.innerHTML, /<span>Visitors<\/span><strong>–<\/strong>/);
});

test("shows zeros and a note with zero visitors", async () => {
  const seen: PanelStats[] = [];
  const t = setup(ID, "landing", async () => ({
    from: 71,
    to: 100,
    total: { views: 0, sessions: 0, visitors: 0, bounces: 0 },
    days: [],
  }));
  await loadPreview(t.el, { ...t.deps, onReady: (s) => seen.push(s) });
  assert.match(t.el.innerHTML, /<span>Visitors<\/span><strong>0<\/strong>/);
  assert.match(t.el.innerHTML, /<span class="land-panel-note">No data yet\.<\/span>/);
  assert.equal(seen.length, 1);
});

for (const [canister, site] of [
  ["", "landing"],
  [ID, ""],
]) {
  test(`no call for canister "${canister}" site "${site}"`, async () => {
    const t = setup(canister, site, async () => stats(5));
    await loadPreview(t.el, t.deps);
    assert.equal(t.calls.create.length + t.calls.stats.length, 0);
    assert.match(t.el.innerHTML, failed);
  });
}
