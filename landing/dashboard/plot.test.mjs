import { test } from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";
import { niceMax, barHeights, gridLines, axisLabels, indexFromX, stepIndex, chartLabel, markerSpots, mountChart } from "./plot.js";

const D = 86400000;
const day = (n) => Math.floor(Date.UTC(2026, 11, 3) / D) - n;
const mk = (vals, startFn = (i) => day(vals.length - 1 - i)) =>
  vals.map((v, i) => ({ label: "", start: startFn(i), views: v * 2, sessions: v, visitors: v }));

test("niceMax rounds up to 1, 2, 2.5, 5 times a power of ten, times 2", () => {
  assert.equal(niceMax(0), 1);
  assert.equal(niceMax(76), 100);
  assert.equal(niceMax(1225), 2000);
  assert.equal(niceMax(3), 4);
  assert.equal(niceMax(45), 50);
  assert.equal(niceMax(4500), 5000);
  assert.equal(niceMax(100), 200);
  assert.equal(niceMax(201), 400);
});

test("barHeights and gridLines", () => {
  assert.deepEqual(barHeights([0, 50, 100], 200), [0, 25, 50]);
  assert.deepEqual(barHeights([5], 0), [0]);
  assert.deepEqual(gridLines(2000, "visitors").map((g) => g.label), ["2,000", "1,000"]);
  assert.deepEqual(gridLines(1, "views-per-session").map((g) => g.label), ["1.0", "0.5"]);
});

test("axisLabels for 7d, 30d and 12m", () => {
  const w = axisLabels(mk([1, 2, 3, 4, 5, 6, 7]), "7d").map((l) => l.text);
  assert.deepEqual(w, ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Today"]);
  const m = axisLabels(mk(Array(30).fill(1)), "30d");
  assert.equal(m[0].text, "Nov 4");
  assert.equal(m[7].text, "Nov 11");
  assert.equal(m[21].text, "Nov 25");
  assert.equal(m[26].text, "");
  assert.equal(m[28].text, "");
  assert.equal(m[29].text, "Today");
  assert.equal(m[29].end, true);
  const y = axisLabels(mk([1, 2], (i) => Math.floor(Date.UTC(2026, 10 + i, 1) / D)), "12m").map((l) => l.text);
  assert.deepEqual(y, ["Nov", "This month"]);
});

test("indexFromX, stepIndex, chartLabel", () => {
  assert.equal(indexFromX(144, 100, 444, 44, 4), 0);
  assert.equal(indexFromX(543, 100, 444, 44, 4), 3);
  assert.equal(indexFromX(120, 100, 444, 44, 4), null);
  assert.equal(indexFromX(545, 100, 444, 44, 4), null);
  assert.equal(indexFromX(5, 0, 0, 0, 4), null);
  assert.equal(stepIndex(null, -1, 5), 4);
  assert.equal(stepIndex(null, 1, 5), 0);
  assert.equal(stepIndex(4, 1, 5), 4);
  assert.equal(stepIndex(0, -1, 5), 0);
  assert.equal(stepIndex(null, 1, 0), null);
  assert.equal(chartLabel("Visitors", "30d"), "Visitors for each day. Use the arrow keys to read a day.");
  assert.match(chartLabel("Visitors", "12m"), /each month\. .* a month\.$/);
});

// ---- fake DOM ----
function fakeEl() {
  const listeners = {};
  const classes = new Set();
  const el = {
    children: [],
    style: {},
    attrs: {},
    textContent: "",
    className: "",
    ownerDocument: null,
    classList: {
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      has: (c) => classes.has(c),
    },
    setAttribute: (k, v) => (el.attrs[k] = v),
    appendChild: (c) => el.children.push(c),
    replaceChildren: (...c) => (el.children = c),
    addEventListener: (t, f) => (listeners[t] = f),
    fire: (t, e = {}) => listeners[t]({ preventDefault() { e.prevented = true; }, ...e }),
    getBoundingClientRect: () => ({ left: 100, width: 400 }),
  };
  return el;
}
function setup() {
  const doc = { createElement: fakeEl, defaultView: null };
  const plot = fakeEl();
  const axis = fakeEl();
  plot.ownerDocument = doc;
  axis.ownerDocument = doc;
  const calls = [];
  const chart = mountChart(plot, axis, { onScrub: (i) => calls.push(i) });
  return { plot, axis, chart, calls, bars: () => plot.children[2].children, marks: () => plot.children[3].children.map((s) => s.children[0]) };
}

test("mountChart draws bars, grid, axis and aria", () => {
  const { plot, axis, chart, bars } = setup();
  chart.update(mk([10, 20, 40, 0, 0, 0, 5]), { metric: "visitors", rangeId: "7d" });
  assert.equal(plot.attrs.tabindex, "0");
  assert.equal(plot.attrs.role, "img");
  assert.equal(plot.attrs["aria-label"], "Visitors for each day. Use the arrow keys to read a day.");
  assert.equal(bars().length, 7);
  assert.equal(bars()[1].style.height, "50%");
  assert.equal(plot.children[0].children[0].textContent, "40");
  assert.equal(plot.children[1].children[0].textContent, "20");
  assert.equal(axis.children.length, 7);
  assert.equal(axis.children[6].textContent, "Today");
});

test("update reuses bars when the count is unchanged", () => {
  const { chart, bars } = setup();
  chart.update(mk([10, 20, 30]), { metric: "visitors", rangeId: "7d" });
  const before = [...bars()];
  chart.update(mk([30, 20, 10]), { metric: "views", rangeId: "7d" });
  assert.deepEqual([...bars()], before);
  assert.notEqual(bars()[0].style.height, bars()[2].style.height);
  chart.update(mk([1, 2]), { metric: "views", rangeId: "7d" });
  assert.equal(bars().length, 2);
});

test("scrub, step and keys call onScrub on change only", () => {
  const { plot, chart, calls, bars } = setup();
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  chart.scrub(2);
  chart.scrub(2);
  assert.deepEqual(calls, [2]);
  assert.equal(plot.classList.has("plot-chart--scrub"), true);
  assert.equal(bars()[2].classList.has("plot-bar--on"), true);
  chart.scrub(null);
  chart.step(-1);
  assert.equal(chart.index(), 3);
  chart.scrub(null);
  chart.step(1);
  assert.equal(chart.index(), 0);
  const e = {};
  plot.fire("keydown", { key: "ArrowRight", ...e });
  assert.equal(chart.index(), 1);
  const esc = { key: "Escape" };
  plot.fire("keydown", esc);
  assert.equal(chart.index(), null);
  assert.equal(esc.prevented, true);
  const other = { key: "a" };
  plot.fire("keydown", other);
  assert.equal(other.prevented, undefined);
  chart.scrub(1);
  plot.fire("blur");
  assert.equal(chart.index(), null);
  chart.scrub(1);
  plot.fire("pointerleave");
  assert.equal(chart.index(), null);
});

test("pointer picks the bar from x", () => {
  const { plot, chart } = setup();
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  plot.fire("pointermove", { clientX: 320 });
  assert.equal(chart.index(), 2);
  plot.fire("pointermove", { clientX: 700 });
  assert.equal(chart.index(), null);
});

test("update resets the scrub", () => {
  const { chart, calls, plot } = setup();
  chart.update(mk([1, 2, 3]), { metric: "visitors", rangeId: "7d" });
  chart.scrub(1);
  chart.update(mk([1, 2, 3]), { metric: "visitors", rangeId: "7d" });
  assert.equal(chart.index(), null);
  assert.deepEqual(calls, [1, null]);
  assert.equal(plot.classList.has("plot-chart--scrub"), false);
});

test("plot.css uses declared tokens only and respects reduced motion", () => {
  const css = readStyle("plot");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared token ${v}`);
  assert.equal(hasRawColor(css), false);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  for (const sel of css.match(/^[^\s@}/][^{]*(?=\{)/gm) ?? []) {
    for (const s of sel.split(",")) assert.match(s.trim(), /^\.dash /);
  }
});

test("plot.css pulses only with data-pulse and no reduced motion", () => {
  const css = readStyle("plot");
  assert.match(css, /\.dash \.plot-live\[hidden\]/);
  assert.match(css, /\.dash \.plot-legend-item\[hidden\]/);
  assert.match(css, /var\(--dash-live\)/);
  const start = css.indexOf("@media (prefers-reduced-motion: no-preference)");
  assert.ok(start >= 0);
  let depth = 0, end = start;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) { end = i; break; }
  }
  const outside = css.slice(0, start) + css.slice(end);
  assert.doesNotMatch(outside.replace(/@keyframes[\s\S]*?\n}\n/g, ""), /animation\s*:/);
  const inside = css.slice(start, end);
  for (const m of inside.matchAll(/([^{}]+)\{[^{}]*animation\s*:/g)) assert.match(m[1], /\[data-pulse\]/);
  assert.match(inside, /animation\s*:/);
});

test("markerSpots: inside, over, equal is inside, null, clamp", () => {
  assert.deepEqual(markerSpots([50], [25], 100), [{ at: 25, over: false }]);
  assert.deepEqual(markerSpots([50], [75], 100), [{ at: 75, over: true }]);
  assert.deepEqual(markerSpots([50], [50], 100), [{ at: 50, over: false }]);
  assert.deepEqual(markerSpots([50, 1], [null, 1], 100), [null, { at: 1, over: false }]);
  assert.deepEqual(markerSpots([1, 1], [500, -5], 100), [{ at: 100, over: true }, { at: 0, over: false }]);
});

test("update without prior hides all markers and keeps the scale", () => {
  const { chart, bars, marks } = setup();
  chart.update(mk([10, 20, 40]), { metric: "visitors", rangeId: "7d" });
  assert.equal(marks().length, 3);
  assert.ok(marks().every((m) => m.hidden === true));
  assert.equal(bars()[2].style.height, "100%");
});

test("update with prior sets bottoms, over, scale top and null hiding", () => {
  const { plot, chart, bars, marks } = setup();
  const p = (v) => ({ views: v * 2, sessions: v, visitors: v });
  chart.update(mk([10, 20, 40]), { metric: "visitors", rangeId: "7d", prior: [p(20), p(10), null] });
  assert.equal(bars()[2].style.height, "100%");
  assert.equal(marks()[0].style.bottom, "50%");
  assert.equal(marks()[0].hidden, false);
  assert.equal(marks()[0].classList.has("plot-mark--over"), true);
  assert.equal(marks()[1].classList.has("plot-mark--over"), false);
  assert.equal(marks()[2].hidden, true);
  const before = [...marks()];
  chart.update(mk([10, 20, 40]), { metric: "visitors", rangeId: "7d", prior: [p(300), null, null] });
  assert.deepEqual([...marks()], before);
  assert.equal(plot.children[0].children[0].textContent, "400");
  assert.equal(bars()[2].style.height, "10%");
  assert.equal(marks()[0].style.bottom, "75%");
});

test("scrub marks plot-mark--on", () => {
  const { chart, marks } = setup();
  const p = { views: 2, sessions: 1, visitors: 1 };
  chart.update(mk([1, 2, 3]), { metric: "visitors", rangeId: "7d", prior: [p, p, p] });
  chart.scrub(1);
  assert.equal(marks()[1].classList.has("plot-mark--on"), true);
  assert.equal(marks()[0].classList.has("plot-mark--on"), false);
});

const bk = (sessions, bounces, i = 0) => ({ label: "", start: day(10 - i), views: sessions, sessions, visitors: sessions, bounces });

test("barHeights gives null for null values", () => {
  assert.deepEqual(barHeights([null, 0.5, 0], 1), [null, 50, 0]);
});

test("gridLines for bounce-rate reads as percents", () => {
  assert.deepEqual(gridLines(0.5, "bounce-rate").map((g) => g.label), ["50%", "25%"]);
  assert.deepEqual(gridLines(1, "bounce-rate").map((g) => g.label), ["100%", "50%"]);
});

test("bounce rate chart: no bar for a day without sessions, class cleared on update", () => {
  const { plot, chart, bars } = setup();
  chart.update([bk(10, 5, 0), bk(0, 0, 1), bk(4, 1, 2)], { metric: "bounce-rate", rangeId: "7d" });
  assert.equal(plot.attrs["aria-label"], "Bounce rate for each day. Use the arrow keys to read a day.");
  assert.deepEqual(bars().map((b) => b.classList.has("plot-bar--none")), [false, true, false]);
  assert.ok(!bars()[1].style.height);
  assert.equal(bars()[0].style.height, "100%");
  chart.update([bk(10, 5, 0), bk(2, 1, 1), bk(4, 1, 2)], { metric: "bounce-rate", rangeId: "7d" });
  assert.ok(bars().every((b) => !b.classList.has("plot-bar--none")));
});

test("bounce rate scale is capped at 100% and is 1 with no values", () => {
  const { plot, chart, bars } = setup();
  chart.update([bk(10, 9, 0), bk(10, 10, 1)], { metric: "bounce-rate", rangeId: "7d" });
  assert.equal(plot.children[0].children[0].textContent, "100%");
  assert.equal(plot.children[1].children[0].textContent, "50%");
  assert.equal(bars()[1].style.height, "100%");
  chart.update([bk(0, 0, 0), bk(5, 0, 1)], { metric: "bounce-rate", rangeId: "7d" });
  assert.equal(plot.children[0].children[0].textContent, "100%");
});

test("a prior bucket without sessions gives a hidden marker; over ignores a missing bar", () => {
  const { chart, marks } = setup();
  chart.update([bk(10, 5, 0), bk(0, 0, 1)], { metric: "bounce-rate", rangeId: "7d", prior: [bk(0, 0), bk(4, 2)] });
  assert.equal(marks()[0].hidden, true);
  assert.equal(marks()[1].hidden, false);
  assert.equal(marks()[1].classList.has("plot-mark--over"), false);
  assert.deepEqual(markerSpots([null], [0.5], 1), [{ at: 50, over: false }]);
});

test("scrub works over a bar without value", () => {
  const { chart, calls } = setup();
  chart.update([bk(10, 5, 0), bk(0, 0, 1)], { metric: "bounce-rate", rangeId: "7d" });
  chart.scrub(1);
  assert.deepEqual(calls, [1]);
});
