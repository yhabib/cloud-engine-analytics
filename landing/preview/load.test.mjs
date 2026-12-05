import test from "node:test";
import assert from "node:assert/strict";
import { loadPreview } from "./load.js";

const ID = "aaaaa-bbbbb-ccccc-ddddd-cai";
const stats = (visitors) => ({
  from: 71,
  to: 100,
  total: { views: 5, sessions: 2, visitors },
  days: [{ day: 100, visitors }],
});

function setup(canister, site, impl) {
  const el = {
    dataset: { canister, site },
    hidden: true,
    innerHTML: "",
    removeAttribute(a) {
      if (a === "hidden") this.hidden = false;
    },
  };
  const calls = { create: [], stats: [] };
  const createClient = (o) => (calls.create.push(o), { stats: async (...a) => (calls.stats.push(a), impl()) });
  return { el, calls, deps: { createClient, todayDay: () => 100 } };
}

test("loads the last 30 days and unhides on success", async () => {
  const t = setup(ID, "landing", async () => stats(1225));
  await loadPreview(t.el, t.deps);
  assert.deepEqual(t.calls.create, [{ canisterId: ID }]);
  assert.deepEqual(t.calls.stats, [["landing", 71, 100]]);
  assert.equal(t.el.hidden, false);
  assert.match(t.el.innerHTML, /<b>1,225 visitors<\/b>/);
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
