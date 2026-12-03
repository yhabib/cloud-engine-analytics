import test from "node:test";
import assert from "node:assert/strict";
import { LIVE_MS, liveView, createLive } from "./live.js";

function setup() {
  const changes = [];
  const reads = [];
  const timers = [];
  const cleared = [];
  const live = createLive({
    read: (site) => new Promise((resolve, reject) => reads.push({ site, resolve, reject })),
    onChange: (c) => changes.push(c),
    setTimer: (fn, ms) => {
      const t = { fn, ms, id: timers.length + 1 };
      timers.push(t);
      return t.id;
    },
    clearTimer: (id) => cleared.push(id),
  });
  return { live, changes, reads, timers, cleared };
}
const tick = () => new Promise((r) => setImmediate(r));

test("liveView", () => {
  assert.deepEqual(liveView(null), { hidden: true, text: "", pulse: false });
  assert.deepEqual(liveView(0), { hidden: false, text: "0", pulse: false });
  assert.deepEqual(liveView(3), { hidden: false, text: "3", pulse: true });
  assert.equal(liveView(1234).text, "1,234");
  assert.equal(LIVE_MS, 30000);
});

test("watch reads at once, reports and schedules the next read", async () => {
  const { live, changes, reads, timers } = setup();
  live.watch("a");
  assert.deepEqual(changes, [null]);
  assert.equal(reads.length, 1);
  assert.equal(reads[0].site, "a");
  assert.equal(timers.length, 0);
  reads[0].resolve(3);
  await tick();
  assert.deepEqual(changes, [null, 3]);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 30000);
  timers[0].fn();
  assert.equal(reads.length, 2);
  assert.equal(timers.length, 1);
});

test("no second timer while a read is in flight", async () => {
  const { live, reads, timers } = setup();
  live.watch("a");
  reads[0].resolve(1);
  await tick();
  timers[0].fn();
  await tick();
  assert.equal(timers.length, 1);
  reads[1].resolve(2);
  await tick();
  assert.equal(timers.length, 2);
});

test("a failed read hides the count and polling goes on", async () => {
  const { live, changes, reads, timers } = setup();
  live.watch("a");
  reads[0].reject(new Error("boom"));
  await tick();
  assert.deepEqual(changes, [null, null]);
  assert.equal(timers.length, 1);
  timers[0].fn();
  reads[1].resolve(5);
  await tick();
  assert.deepEqual(changes, [null, null, 5]);
  assert.equal(timers.length, 2);
});

test("watching the same site again does nothing", () => {
  const { live, changes, reads } = setup();
  live.watch("a");
  live.watch("a");
  assert.equal(reads.length, 1);
  assert.deepEqual(changes, [null]);
});

test("switching site clears the timer and drops the late result", async () => {
  const { live, changes, reads, timers, cleared } = setup();
  live.watch("a");
  reads[0].resolve(1);
  await tick();
  timers[0].fn();
  live.watch("b");
  assert.equal(reads[2].site, "b");
  reads[1].resolve(9);
  await tick();
  assert.deepEqual(changes, [null, 1, null]);
  assert.equal(timers.length, 1);
  reads[2].resolve(4);
  await tick();
  assert.equal(changes.at(-1), 4);
  assert.equal(timers.length, 2);
  live.watch("c");
  assert.deepEqual(cleared, [2]);
});

test("switching while a timer is pending clears it", async () => {
  const { live, reads, timers, cleared } = setup();
  live.watch("a");
  reads[0].resolve(1);
  await tick();
  live.watch("b");
  assert.deepEqual(cleared, [timers[0].id]);
});

test("stop clears the timer, hides and stops reading", async () => {
  const { live, changes, reads, timers, cleared } = setup();
  live.watch("a");
  reads[0].resolve(2);
  await tick();
  live.stop();
  assert.deepEqual(cleared, [1]);
  assert.equal(changes.at(-1), null);
  assert.equal(reads.length, 1);
  assert.equal(timers.length, 1);
});
