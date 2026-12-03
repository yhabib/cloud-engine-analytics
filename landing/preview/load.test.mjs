import test from "node:test";
import assert from "node:assert/strict";
import { loadPreview } from "./load.js";

const ID = "aaaaa-bbbbb-ccccc-ddddd-cai";
const stats = { from: 71, to: 100, total: { views: 5, sessions: 2, visitors: 1 }, days: [] };

function setup(canister, site, impl) {
  const writes = [];
  const el = { dataset: { canister, site }, set innerHTML(v) { writes.push(v); }, get innerHTML() { return writes.at(-1); } };
  const calls = { create: [], stats: [] };
  const createClient = (o) => (calls.create.push(o), { stats: async (...a) => (calls.stats.push(a), impl()) });
  return { el, writes, calls, deps: { createClient, todayDay: () => 100 } };
}

test("loads stats for the last 30 days, loading first", async () => {
  const t = setup(ID, "landing", async () => stats);
  await loadPreview(t.el, t.deps);
  assert.deepEqual(t.calls.create, [{ canisterId: ID }]);
  assert.deepEqual(t.calls.stats, [["landing", 71, 100]]);
  assert.match(t.writes[0], /Loading the live stats/);
  assert.match(t.writes[1], /<svg class="chart"/);
  assert.equal(t.writes.length, 2);
});

test("shows unavailable when stats rejects", async () => {
  const t = setup(ID, "landing", async () => { throw new Error("x"); });
  await loadPreview(t.el, t.deps);
  assert.match(t.el.innerHTML, /not available right now/);
});

for (const [canister, site] of [["", "landing"], ["nope", "landing"], [ID, ""]]) {
  test(`no call for canister "${canister}" site "${site}"`, async () => {
    const t = setup(canister, site, async () => stats);
    await loadPreview(t.el, t.deps);
    assert.equal(t.calls.create.length + t.calls.stats.length, 0);
    assert.match(t.el.innerHTML, /not available right now/);
  });
}
