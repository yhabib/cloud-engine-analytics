import test from "node:test";
import assert from "node:assert/strict";
import { mountScrub } from "./scrub.js";

function setup() {
  const mk = () => {
    const s = new Set();
    return { classList: { toggle: (c, on) => (on ? s.add(c) : s.delete(c)), has: (c) => s.has(c) } };
  };
  const handlers = {};
  const chart = { ...mk(), addEventListener: (t, f) => (handlers[t] = f) };
  const bars = Array.from({ length: 30 }, mk);
  const sentence = { innerHTML: "" };
  const values = Array.from({ length: 30 }, (_, i) => i + 1);
  const api = mountScrub({
    chart,
    bars,
    sentence,
    rect: () => ({ left: 10, width: 300 }),
    values,
    from: 20790 - 29,
    total: 465,
  });
  const key = (k) => {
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
  assert.ok(t.bars[15].classList.has("land-traffic-bar--on"));
  assert.ok(t.chart.classList.has("land-traffic-chart--scrub"));
  assert.match(t.sentence.innerHTML, /<b>16 visitors<\/b> on /);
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
  assert.match(t.sentence.innerHTML, /<b>30 visitors<\/b> on Thursday, Dec 3\./);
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
