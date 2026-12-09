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
  const el: PreviewElement & { hidden: boolean } = {
    dataset: { canister, site },
    hidden: true,
    innerHTML: "",
    removeAttribute(a: string) {
      if (a === "hidden") this.hidden = false;
    },
  };
  const calls: { create: { canisterId: string }[]; stats: [string, number, number][] } = { create: [], stats: [] };
  const createClient: PreviewDeps["createClient"] = (o) => (
    calls.create.push(o), { stats: async (...a) => (calls.stats.push(a), impl()) }
  );
  const deps: PreviewDeps = { createClient, todayDay: () => 100 };
  return { el, calls, deps };
}

test("loads the last 30 days and unhides on success", async () => {
  const t = setup(ID, "landing", async () => stats(1225));
  await loadPreview(t.el, t.deps);
  assert.deepEqual(t.calls.create, [{ canisterId: ID }]);
  assert.deepEqual(t.calls.stats, [["landing", 71, 100]]);
  assert.equal(t.el.hidden, false);
  assert.match(t.el.innerHTML, /<b>1,225 visitors<\/b> in the <b>last 7 days<\/b>/);
  assert.match(t.el.innerHTML, /data-range="7d" aria-pressed="true"/);
  assert.match(t.el.innerHTML, /data-metric="visitors" aria-pressed="true"/);
});

test("calls onReady with the stats on success only", async () => {
  const ok = setup(ID, "landing", async () => stats(3));
  const seen: unknown[] = [];
  await loadPreview(ok.el, { ...ok.deps, onReady: (s) => seen.push(s) });
  assert.equal(seen.length, 1);
  assert.equal((seen[0] as PanelStats).total?.visitors, 3);
  const bad = setup(ID, "landing", async () => stats(0));
  await loadPreview(bad.el, { ...bad.deps, onReady: (s) => seen.push(s) });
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
  assert.equal(t.el.hidden, false);
  assert.ok(!t.el.innerHTML.includes("land-panel-you"));
});

test("stays hidden and empty when stats rejects", async () => {
  const t = setup(ID, "landing", async () => {
    throw new Error("x");
  });
  await loadPreview(t.el, t.deps);
  assert.equal(t.el.hidden, true);
  assert.equal(t.el.innerHTML, "");
});

test("stays hidden and empty with zero visitors", async () => {
  const t = setup(ID, "landing", async () => stats(0));
  await loadPreview(t.el, t.deps);
  assert.equal(t.el.hidden, true);
  assert.equal(t.el.innerHTML, "");
});

for (const [canister, site] of [
  ["", "landing"],
  ["nope", "landing"],
  [ID, ""],
]) {
  test(`no call for canister "${canister}" site "${site}"`, async () => {
    const t = setup(canister, site, async () => stats(5));
    await loadPreview(t.el, t.deps);
    assert.equal(t.calls.create.length + t.calls.stats.length, 0);
    assert.equal(t.el.hidden, true);
    assert.equal(t.el.innerHTML, "");
  });
}
