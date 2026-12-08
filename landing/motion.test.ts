import test from "node:test";
import assert from "node:assert/strict";
import { init, type MotionDeps } from "./motion.ts";

class El {
  classes = new Set<string>();
  props = new Map<string, string>();
  classList = { add: (c: string) => void this.classes.add(c) };
  style = { setProperty: (k: string, v: string) => void this.props.set(k, v) };
}

function setup(opts: { reduce?: boolean; webdriver?: boolean; io?: boolean } = {}) {
  const words = Array.from({ length: 6 }, () => new El());
  const dot = new El();
  const rv = [new El(), new El()];
  const html = new El();
  const observed: El[] = [];
  const unobserved: El[] = [];
  let callback: ((entries: unknown[]) => void) | undefined;
  class FakeObserver {
    constructor(cb: (entries: unknown[]) => void) {
      callback = cb;
    }
    observe(el: El) {
      observed.push(el);
    }
    unobserve(el: El) {
      unobserved.push(el);
    }
  }
  const lists: Record<string, El[]> = {
    ".land-hero .land-h1 .land-w": words,
    ".land-hero .land-h1 .land-dot": [dot],
    ".land-rv": rv,
  };
  const deps = {
    root: { documentElement: html, querySelectorAll: (s: string) => lists[s] ?? [] },
    matchMedia: () => ({ matches: opts.reduce ?? false }),
    navigator: { webdriver: opts.webdriver ?? false },
    IntersectionObserver: opts.io === false ? undefined : FakeObserver,
  } as unknown as MotionDeps;
  init(deps);
  return {
    words,
    dot,
    rv,
    html,
    observed,
    unobserved,
    fire: (el: El) => callback?.([{ isIntersecting: true, target: el }]),
  };
}

test("adds js-motion when motion is allowed", () => {
  assert.ok(setup().html.classes.has("js-motion"));
});

test("does nothing with reduced motion", () => {
  const s = setup({ reduce: true });
  assert.ok(!s.html.classes.has("js-motion"));
  assert.equal(s.observed.length, 0);
  assert.equal(s.words[0].props.size, 0);
});

test("does nothing when navigator.webdriver is true", () => {
  const s = setup({ webdriver: true });
  assert.ok(!s.html.classes.has("js-motion"));
  assert.equal(s.observed.length, 0);
});

test("words get 70ms steps and the dot follows the last word", () => {
  const s = setup();
  assert.deepEqual(
    s.words.map((w) => w.props.get("animation-delay")),
    ["0ms", "70ms", "140ms", "210ms", "280ms", "350ms"],
  );
  assert.equal(s.dot.props.get("animation-delay"), "620ms");
});

test("an observed .land-rv gets land-in once and is unobserved", () => {
  const s = setup();
  assert.deepEqual(s.observed, s.rv);
  s.fire(s.rv[0]);
  assert.ok(s.rv[0].classes.has("land-in"));
  assert.ok(!s.rv[1].classes.has("land-in"));
  assert.deepEqual(s.unobserved, [s.rv[0]]);
});

test("without IntersectionObserver every .land-rv is shown at once", () => {
  const s = setup({ io: false });
  assert.ok(s.rv.every((el) => el.classes.has("land-in")));
});
