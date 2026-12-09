import test from "node:test";
import assert from "node:assert/strict";
import { html } from "@cloud-engine-analytics/shared/ui/html.ts";
import { mountScrub } from "./scrub.ts";
import type { ScrubOptions } from "./scrub.ts";

type Handlers = {
  pointermove(e: { clientX: number }): void;
  keydown(e: { key: string; preventDefault(): void }): void;
  pointerleave(): void;
  blur(): void;
};

function setup() {
  const mk = () => {
    const s = new Set<string>();
    return {
      classList: {
        toggle: (c: string, on?: boolean) => (on ? s.add(c) : s.delete(c)),
        has: (c: string) => s.has(c),
      },
    };
  };
  const handlers = {} as Handlers;
  const chart = {
    ...mk(),
    addEventListener: (<K extends keyof Handlers>(t: K, f: Handlers[K]) => {
      handlers[t] = f;
    }) as ScrubOptions["chart"]["addEventListener"],
  };
  const bars = Array.from({ length: 30 }, mk);
  const sentence = { innerHTML: "" };
  const api = mountScrub({
    chart,
    bars,
    sentence,
    rect: () => ({ left: 10, width: 300 }),
    rangeSentence: () => html`This page had <b>465 visitors</b> in the last 30 days.`,
    daySentence: (i) => html`This page had <b>${i + 1} visitors</b> on day ${i}.`,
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
  return { api, chart, bars, sentence, handlers, key };
}

test("pointer picks the bar under it and leave clears", () => {
  const t = setup();
  t.handlers.pointermove({ clientX: 10 + 305 * 0 + 155 });
  assert.equal(t.api.index(), 15);
  assert.ok(t.bars[15].classList.has("land-panel-bar--on"));
  assert.ok(t.chart.classList.has("land-panel-chart--scrub"));
  assert.match(t.sentence.innerHTML, /<b>16 visitors<\/b> on day 15/);
  t.handlers.pointermove({ clientX: 500 });
  assert.equal(t.api.index(), null);
  t.handlers.pointermove({ clientX: 12 });
  t.handlers.pointerleave();
  assert.equal(t.api.index(), null);
  assert.equal(t.sentence.innerHTML, "This page had <b>465 visitors</b> in the last 30 days.");
});

test("keys: left from nothing goes to last, right to first, escape clears", () => {
  const t = setup();
  assert.equal(t.key("ArrowLeft").prevented, true);
  assert.equal(t.api.index(), 29);
  assert.match(t.sentence.innerHTML, /<b>30 visitors<\/b> on day 29\./);
  t.key("ArrowLeft");
  assert.equal(t.api.index(), 28);
  t.key("Escape");
  assert.equal(t.api.index(), null);
  t.key("ArrowRight");
  assert.equal(t.api.index(), 0);
  t.handlers.blur();
  assert.equal(t.api.index(), null);
});

test("other keys are left alone", () => {
  const t = setup();
  assert.equal(t.key("Tab").prevented, false);
  assert.equal(t.api.index(), null);
});
