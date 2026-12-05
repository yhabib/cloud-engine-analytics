import { test } from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";
import { ROW_METRICS, mountMetricRow } from "./metric-row.js";

function fakeEl() {
  const el = {
    className: "",
    attrs: {},
    children: [],
    listeners: {},
    textContent: "",
    ownerDocument: { createElement: fakeEl },
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    },
    appendChild(c) {
      this.children.push(c);
      return c;
    },
    replaceChildren(...c) {
      this.children = c;
    },
    addEventListener(t, f) {
      this.listeners[t] = f;
    },
  };
  return el;
}

const total = { views: 3000, sessions: 1300, visitors: 1225, bounces: 500 };
const series = [
  { views: 100, sessions: 50, visitors: 40, bounces: 10 },
  { views: 90, sessions: 30, visitors: 25, bounces: 5 },
];
const nums = (el) => el.children.map((b) => b.children[1].textContent);
const pressed = (el) => el.children.map((b) => b.attrs["aria-pressed"]);

test("mount builds five buttons", () => {
  const el = fakeEl();
  el.className = "x";
  mountMetricRow(el);
  assert.deepEqual(ROW_METRICS, ["visitors", "views", "sessions", "views-per-session", "bounce-rate"]);
  assert.equal(el.className, "x metric-row");
  assert.equal(el.attrs.role, "group");
  assert.equal(el.attrs["aria-label"], "Metrics");
  assert.deepEqual(
    el.children.map((b) => b.children[0].textContent),
    ["Visitors", "Page views", "Sessions", "Views per session", "Bounce rate"],
  );
  el.children.forEach((b, i) => {
    assert.equal(b.attrs.type, "button");
    assert.equal(b.className, "metric-btn");
    assert.equal(b.attrs["data-metric"], ROW_METRICS[i]);
    assert.equal(b.children[0].className, "metric-label");
    assert.equal(b.children[1].className, "metric-num");
  });
});

test("update shows totals and presses the metric", () => {
  const el = fakeEl();
  const row = mountMetricRow(el);
  row.update({ total, series, metric: "views" });
  assert.deepEqual(nums(el), ["1,225", "3,000", "1,300", "2.3", "38%"]);
  assert.deepEqual(pressed(el), ["false", "true", "false", "false", "false"]);
  row.update({ total, series, metric: "bounce-rate" });
  assert.deepEqual(pressed(el), ["false", "false", "false", "false", "true"]);
});

test("scrub shows the day, then the totals", () => {
  const el = fakeEl();
  const row = mountMetricRow(el);
  row.update({ total, series, metric: "visitors" });
  row.scrub(1);
  assert.deepEqual(nums(el), ["25", "90", "30", "3.0", "17%"]);
  row.scrub(null);
  assert.deepEqual(nums(el), ["1,225", "3,000", "1,300", "2.3", "38%"]);
  row.scrub(0);
  row.scrub(5);
  assert.deepEqual(nums(el), ["1,225", "3,000", "1,300", "2.3", "38%"]);
  row.scrub(-1);
  assert.deepEqual(nums(el), ["1,225", "3,000", "1,300", "2.3", "38%"]);
  row.scrub(1);
  row.update({ total, series, metric: "visitors" });
  assert.deepEqual(nums(el), ["1,225", "3,000", "1,300", "2.3", "38%"]);
});

test("click calls onPick with the id", () => {
  const el = fakeEl();
  const picked = [];
  mountMetricRow(el, { onPick: (id) => picked.push(id) });
  el.children[2].listeners.click();
  el.children[3].listeners.click();
  el.children[4].listeners.click();
  assert.deepEqual(picked, ["sessions", "views-per-session", "bounce-rate"]);
});

test("bounce rate shows an en dash without sessions", () => {
  const el = fakeEl();
  const row = mountMetricRow(el);
  assert.equal(nums(el)[4], "\u2013");
  row.update({ total: { views: 5, sessions: 0, visitors: 2, bounces: 0 }, series: [], metric: "views" });
  assert.equal(nums(el)[4], "\u2013");
});

test("metric-row.css uses tokens, scoped selectors, both queries", () => {
  const css = readStyle("metric-row");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared token ${v}`);
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(css);
  for (const { selectors } of rules) for (const s of selectors) assert.ok(s.startsWith(".dash "), `selector ${s}`);
  assert.ok(rules.some((r) => r.media === "(max-width: 900px)" && r.decls["grid-template-columns"] === "1fr 1fr"));
  assert.ok(rules.some((r) => r.media === "(prefers-reduced-motion: reduce)"));
});
