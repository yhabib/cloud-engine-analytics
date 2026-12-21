import test from "node:test";
import assert from "node:assert/strict";
import { mountScrub } from "./scrub.ts";
import type { ScrubOptions } from "./scrub.ts";

type Handlers = {
  pointermove(e: { clientX: number }): void;
  pointerdown(e: { clientX: number }): void;
  keydown(e: { key: string; preventDefault(): void }): void;
  pointerleave(): void;
  blur(): void;
};

function setup() {
  const handlers = {} as Handlers;
  const chart = {
    addEventListener: (<K extends keyof Handlers>(t: K, f: Handlers[K]) => {
      handlers[t] = f;
    }) as ScrubOptions["chart"]["addEventListener"],
  };
  const shown: [number | null, boolean][] = [];
  const api = mountScrub({
    chart,
    count: 30,
    rect: () => ({ left: 10, width: 300 }),
    show: (i, byKey) => shown.push([i, byKey]),
  });
  const key = (k: string) => {
    const e = {
      key: k,
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
    };
    handlers.keydown(e);
    return e;
  };
  return { api, shown, handlers, key };
}

test("the pointer picks the day under it, a tap too, and leave clears", () => {
  const t = setup();
  t.handlers.pointermove({ clientX: 10 + 155 });
  assert.equal(t.api.index(), 15);
  // The same day again shows nothing new.
  t.handlers.pointermove({ clientX: 10 + 156 });
  t.handlers.pointermove({ clientX: 500 });
  assert.equal(t.api.index(), null);
  t.handlers.pointerdown({ clientX: 12 });
  assert.equal(t.api.index(), 0);
  t.handlers.pointerleave();
  assert.equal(t.api.index(), null);
  assert.deepEqual(t.shown, [
    [15, false],
    [null, false],
    [0, false],
    [null, false],
  ]);
});

test("keys: left from nothing goes to last, right to first, escape clears", () => {
  const t = setup();
  assert.equal(t.key("ArrowLeft").prevented, true);
  assert.equal(t.api.index(), 29);
  t.key("ArrowLeft");
  assert.equal(t.api.index(), 28);
  t.key("Escape");
  assert.equal(t.api.index(), null);
  t.key("ArrowRight");
  assert.equal(t.api.index(), 0);
  t.handlers.blur();
  assert.equal(t.api.index(), null);
  assert.deepEqual(t.shown, [
    [29, true],
    [28, true],
    [null, false],
    [0, true],
    [null, false],
  ]);
});

test("other keys are left alone", () => {
  const t = setup();
  assert.equal(t.key("Tab").prevented, false);
  assert.equal(t.api.index(), null);
});
