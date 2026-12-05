import { test } from "node:test";
import assert from "node:assert/strict";
import { mountChart } from "./plot.js";
import { mountMetricRow } from "./metric-row.js";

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
    fire: (t, e = {}) =>
      listeners[t]({
        preventDefault() {
          e.prevented = true;
        },
        ...e,
      }),
    getBoundingClientRect: () => ({ left: 100, width: 400 }),
  };
  return el;
}
const D = 86400000;
const series = [3, 5, 8, 2].map((v, i) => ({
  label: "",
  start: Math.floor(Date.UTC(2026, 11, 3) / D) - 3 + i,
  views: v * 3,
  sessions: v + 1,
  visitors: v,
  bounces: 0,
}));
const total = series.reduce(
  (t, b) => ({
    views: t.views + b.views,
    sessions: t.sessions + b.sessions,
    visitors: t.visitors + b.visitors,
    bounces: 0,
  }),
  { views: 0, sessions: 0, visitors: 0, bounces: 0 },
);

test("scrubbing the chart shows one day in the metric row, and the totals again after", () => {
  const doc = { createElement: fakeEl, defaultView: null };
  const el = fakeEl();
  const plot = fakeEl();
  const axis = fakeEl();
  for (const e of [el, plot, axis]) e.ownerDocument = doc;
  const row = mountMetricRow(el, {});
  const chart = mountChart(plot, axis, { onScrub: (i) => row.scrub(i) });
  const nums = () => el.children.map((b) => b.children[1].textContent);
  const of = (c) =>
    [c.visitors, c.views, c.sessions, c.views / c.sessions]
      .map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)))
      .concat(`${Math.round((c.bounces / c.sessions) * 100)}%`);
  row.update({ total, series, metric: "visitors" });
  chart.update(series, { metric: "visitors", rangeId: "7d" });
  assert.deepEqual(nums(), of(total));
  chart.scrub(2);
  assert.deepEqual(nums(), of(series[2]));
  chart.scrub(null);
  assert.deepEqual(nums(), of(total));
});
