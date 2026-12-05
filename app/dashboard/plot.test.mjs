import { test } from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";
import { hourBuckets, minuteBuckets } from "./range.js";
import {
  niceMax,
  seriesValues,
  barHeights,
  gridLines,
  axisLabels,
  indexFromX,
  stepIndex,
  chartLabel,
  mountChart,
  barText,
} from "./plot.js";

const D = 86400000;
const day = (n) => Math.floor(Date.UTC(2026, 11, 3) / D) - n;
const mk = (vals, startFn = (i) => day(vals.length - 1 - i)) =>
  vals.map((v, i) => ({ label: "", start: startFn(i), views: v * 2, sessions: v, visitors: v }));

test("niceMax steps, whole halves and ratios", () => {
  assert.equal(niceMax(21, true), 24);
  assert.equal(niceMax(9, true), 10);
  assert.equal(niceMax(76, true), 80);
  assert.equal(niceMax(0, true), 2);
  assert.equal(niceMax(0, false), 1);
  assert.equal(niceMax(1, false), 1);
  assert.equal(niceMax(2.3, false), 2.4);
  assert.equal(niceMax(-3, false), 1);
  assert.equal(niceMax(81, false), 100);
});

test("grid labels follow the new scale", () => {
  for (const [max, top, half] of [
    [21, "24", "12"],
    [9, "10", "5"],
    [76, "80", "40"],
  ]) {
    const { plot, chart } = setup();
    chart.update(mk([max, 1]), { metric: "visitors", rangeId: "7d" });
    assert.equal(plot.children[0].children[0].textContent, top);
    assert.equal(plot.children[1].children[0].textContent, half);
  }
});

test("a day with 0 has no bar", () => {
  const { chart, bars } = setup();
  chart.update(mk([0, 5, 0]), { metric: "visitors", rangeId: "7d" });
  assert.deepEqual(
    bars().map((b) => b.classList.has("plot-bar--zero")),
    [true, false, true],
  );
  assert.equal(bars()[0].style.height, "0%");
  assert.equal(bars()[2].style.height, "0%");
  chart.update(mk([3, 5, 0]), { metric: "visitors", rangeId: "7d" });
  assert.equal(bars()[0].classList.has("plot-bar--zero"), false);
  assert.equal(bars()[2].classList.has("plot-bar--zero"), true);
  const zero = cssRules(readStyle("plot")).find((r) => r.selectors.includes(".dash .plot-bar--zero"));
  assert.equal(zero?.decls["min-height"], "0");
});

test("barHeights and gridLines", () => {
  assert.deepEqual(barHeights([0, 50, 100], 200), [0, 25, 50]);
  assert.deepEqual(barHeights([5], 0), [0]);
  assert.deepEqual(
    gridLines(2000, "visitors").map((g) => g.label),
    ["2,000", "1,000"],
  );
  assert.deepEqual(
    gridLines(1, "views-per-session").map((g) => g.label),
    ["1.0", "0.5"],
  );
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
  const y = axisLabels(
    mk([1, 2], (i) => Math.floor(Date.UTC(2026, 10 + i, 1) / D)),
    "12m",
  ).map((l) => l.text);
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
    parentNode: null,
    nextSibling: null,
    appendChild: (c) => el.children.push(c),
    insertBefore: (c, ref) => {
      const i = ref ? el.children.indexOf(ref) : -1;
      if (i < 0) el.children.push(c);
      else el.children.splice(i, 0, c);
      c.parentNode = el;
      const k = el.children.indexOf(c);
      for (let j = 0; j < el.children.length; j++) el.children[j].nextSibling = el.children[j + 1] ?? null;
      return k;
    },
    replaceChildren: (...c) => (el.children = c),
    addEventListener: (t, f) => (listeners[t] = f),
    fire: (t, e = {}) =>
      listeners[t]({
        preventDefault() {
          e.prevented = true;
        },
        ...e,
      }),
    contains: (n) => n === el || el.children.some((c) => c.contains?.(n)),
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
  const parent = fakeEl();
  parent.children.push(plot);
  plot.parentNode = parent;
  const calls = [];
  const chart = mountChart(plot, axis, { onScrub: (i) => calls.push(i) });
  return { plot, axis, chart, calls, live: plot.nextSibling, bars: () => plot.children[2].children };
}

test("mountChart draws bars, grid, axis and aria", () => {
  const { plot, axis, chart, bars } = setup();
  chart.update(mk([10, 20, 40, 0, 0, 0, 5]), { metric: "visitors", rangeId: "7d" });
  assert.equal(plot.attrs.tabindex, "0");
  assert.equal(plot.attrs.role, undefined);
  assert.equal(plot.children[2].attrs.role, "img");
  assert.equal(plot.children[2].attrs["aria-label"], "Visitors for each day. Use the arrow keys to read a day.");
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
  const rules = cssRules(css);
  assert.ok(rules.some((r) => r.media === "(prefers-reduced-motion: reduce)"));
  for (const { selectors } of rules) for (const s of selectors) assert.match(s, /^\.dash /);
});

const bk = (sessions, bounces, i = 0) => ({
  label: "",
  start: day(10 - i),
  views: sessions,
  sessions,
  visitors: sessions,
  bounces,
});

test("barHeights gives null for null values", () => {
  assert.deepEqual(barHeights([null, 0.5, 0], 1), [null, 50, 0]);
});

test("gridLines for bounce-rate reads as percents", () => {
  assert.deepEqual(
    gridLines(0.5, "bounce-rate").map((g) => g.label),
    ["50%", "25%"],
  );
  assert.deepEqual(
    gridLines(1, "bounce-rate").map((g) => g.label),
    ["100%", "50%"],
  );
});

test("bounce rate chart: no bar for a day without sessions, class cleared on update", () => {
  const { plot, chart, bars } = setup();
  chart.update([bk(10, 5, 0), bk(0, 0, 1), bk(4, 1, 2)], { metric: "bounce-rate", rangeId: "7d" });
  assert.equal(plot.children[2].attrs["aria-label"], "Bounce rate for each day. Use the arrow keys to read a day.");
  assert.deepEqual(
    bars().map((b) => b.classList.has("plot-bar--none")),
    [false, true, false],
  );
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

test("scrub works over a bar without value", () => {
  const { chart, calls } = setup();
  chart.update([bk(10, 5, 0), bk(0, 0, 1)], { metric: "bounce-rate", rangeId: "7d" });
  chart.scrub(1);
  assert.deepEqual(calls, [1]);
});

test("Today at 10:30 UTC has 11 bars and 13 without", () => {
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets(
    [{ hour: d * 24 + 2, views: 4, sessions: 1, visitors: 1, bounces: 0 }],
    d,
    Date.UTC(2026, 11, 3, 10, 30),
  );
  const h = barHeights(seriesValues(hb, "views"), 10);
  assert.equal(h.filter((x) => x != null).length, 11);
  assert.equal(h.filter((x) => x == null).length, 13);
  assert.equal(h[10] != null && h[11] == null, true);
});

test("axis and chart labels for hour and minute ranges", () => {
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets([], d, Date.UTC(2026, 11, 3, 10));
  for (const rangeId of ["today", "yesterday"]) {
    const labels = axisLabels(hb, rangeId);
    const texts = labels.map((l) => l.text);
    assert.deepEqual(texts.filter(Boolean), ["00:00 UTC", "06:00", "12:00", "18:00"]);
    assert.equal(texts[6], "06:00");
    assert.equal(
      labels.every((l) => !l.end),
      true,
    );
  }
  const mb = minuteBuckets(Array.from({ length: 30 }, (_, i) => ({ minute: 1000 + i, views: 0, visitors: 0 })));
  const r = axisLabels(mb, "realtime");
  assert.deepEqual(
    r.map((l, i) => [i, l.text, l.end]).filter((x) => x[1]),
    [
      [0, "-30 min", false],
      [10, "-20 min", false],
      [20, "-10 min", false],
      [29, "Now", true],
    ],
  );
  const days = mk([1, 2, 3, 4]);
  const m = axisLabels(days, "mtd");
  assert.equal(m[3].text, "Today");
  assert.equal(m[3].end, true);
  assert.equal(chartLabel("Visitors", "today"), "Visitors for each hour (UTC). Use the arrow keys to read an hour.");
  assert.equal(
    chartLabel("Visitors", "yesterday"),
    "Visitors for each hour (UTC). Use the arrow keys to read an hour.",
  );
  assert.match(chartLabel("Visitors", "realtime"), /each minute\./);
  assert.match(chartLabel("Visitors", "mtd"), /each day\./);
  for (const [rangeId, series] of [
    ["7d", mk(Array(7).fill(1))],
    ["30d", mk(Array(30).fill(1))],
    ["12m", mk([1, 2], (i) => Math.floor(Date.UTC(2026, 10 + i, 1) / D))],
    ["realtime", mb],
  ]) {
    assert.equal(
      axisLabels(series, rangeId).some((l) => l.text.includes("UTC")),
      false,
    );
    assert.equal(chartLabel("Visitors", rangeId).includes("UTC"), false);
  }
});

test("mounted chart labels the first hour axis span as 00:00 UTC", () => {
  const { plot, axis, chart } = setup();
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  chart.update(hourBuckets([], d, Date.UTC(2026, 11, 3, 10)), { metric: "visitors", rangeId: "today" });
  assert.equal(axis.children[0].textContent, "00:00 UTC");
  assert.equal(axis.children[6].textContent, "06:00");
  assert.equal(
    plot.children[2].attrs["aria-label"],
    "Visitors for each hour (UTC). Use the arrow keys to read an hour.",
  );
});

test("update marks spike bars and clears them", () => {
  const { chart, bars } = setup();
  const has = () => bars().map((b) => b.classList.has("plot-bar--spike"));
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d", spikes: [false, true, false, true] });
  assert.deepEqual(has(), [false, true, false, true]);
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  assert.deepEqual(has(), [false, false, false, false]);
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d", spikes: [false, true] });
  assert.deepEqual(has(), [false, true, false, false]);
});

test("aria-label gets the spike sentence only with a spike", () => {
  const { plot, chart } = setup();
  const base = "Visitors for each day. Use the arrow keys to read a day.";
  chart.update(mk([1, 2]), { metric: "visitors", rangeId: "7d", spikes: [false, true] });
  assert.equal(plot.children[2].attrs["aria-label"], `${base} Marked bars are well above the usual for their weekday.`);
  chart.update(mk([1, 2]), { metric: "visitors", rangeId: "7d", spikes: [false, false] });
  assert.equal(plot.children[2].attrs["aria-label"], base);
});

test("touch tap scrubs, survives pointerleave, second tap closes", () => {
  const { plot, chart, calls } = setup();
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  const touch = (x) => plot.fire("pointerdown", { pointerType: "touch", clientX: x });
  touch(320);
  assert.equal(chart.index(), 2);
  assert.deepEqual(calls, [2]);
  plot.fire("pointerleave", { pointerType: "touch" });
  assert.equal(chart.index(), 2);
  touch(150);
  assert.equal(chart.index(), 0);
  touch(150);
  assert.equal(chart.index(), null);
  assert.deepEqual(calls, [2, 0, null]);
});

test("mouse pointerleave still clears and mouse down scrubs", () => {
  const { plot, chart } = setup();
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  plot.fire("pointerdown", { pointerType: "mouse", clientX: 320 });
  assert.equal(chart.index(), 2);
  plot.fire("pointerleave", { pointerType: "mouse" });
  assert.equal(chart.index(), null);
});

test("pointerdown picks a bar, a tap outside clears it, touch leave keeps it", () => {
  const { plot, chart, calls } = setup();
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  plot.fire("pointerdown", { clientX: 320 });
  assert.equal(chart.index(), 2);
  plot.fire("pointerleave", { pointerType: "touch" });
  assert.equal(chart.index(), 2);
  plot.fire("pointerdown", { clientX: 700 });
  assert.equal(chart.index(), null);
  assert.deepEqual(calls, [2, null]);
});

test("barText for a day, an hour, a minute, a month, a future bucket and null", () => {
  assert.equal(
    barText({ start: Math.floor(Date.UTC(2026, 11, 1) / D), visitors: 42 }, "visitors", "30d"),
    "Tuesday, Dec 1: 42 visitors.",
  );
  assert.equal(
    barText({ start: Math.floor(Date.UTC(2026, 11, 1) / D), visitors: 1 }, "visitors", "7d"),
    "Tuesday, Dec 1: 1 visitor.",
  );
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets(
    [
      { hour: d * 24 + 9, views: 4, sessions: 1, visitors: 1, bounces: 0 },
      { hour: d * 24 + 23, views: 2, sessions: 1, visitors: 1, bounces: 0 },
    ],
    d,
    Date.UTC(2026, 11, 3, 23, 30),
  );
  assert.equal(barText(hb[9], "views", "today"), "09:00 to 10:00 UTC: 4 page views.");
  assert.equal(barText(hb[23], "views", "today"), "23:00 to 00:00 UTC: 2 page views.");
  const mb = minuteBuckets([{ minute: 9 * 60 + 5, views: 3, visitors: 2 }]);
  assert.equal(barText(mb[0], "visitors", "realtime"), "09:05 UTC: 2 visitors.");
  const m = { start: Math.floor(Date.UTC(2026, 11, 1) / D), visitors: 5, sessions: 5, views: 5 };
  assert.equal(barText(m, "visitors", "12m"), "December: 5 visitors.");
  assert.equal(barText({ ...m, future: true }, "visitors", "30d"), "Tuesday, Dec 1: no data.");
  assert.equal(barText({ ...m, sessions: 0, bounces: 0 }, "bounce-rate", "30d"), "Tuesday, Dec 1: no data.");
  assert.equal(barText({ ...m, sessions: 4, bounces: 1 }, "bounce-rate", "30d"), "Tuesday, Dec 1: 25% bounce rate.");
});

test("live region is the plot's next sibling and only keyboard selection fills it", () => {
  const { plot, chart, live } = setup();
  assert.ok(live);
  assert.equal(live.className, "visually-hidden");
  assert.equal(live.attrs["aria-live"], "polite");
  assert.equal(plot.children.includes(live), false);
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  assert.equal(live.textContent, "");
  plot.fire("pointermove", { clientX: 320 });
  assert.equal(live.textContent, "");
  chart.scrub(1);
  assert.equal(live.textContent, "");
  chart.scrub(null);
  plot.fire("keydown", { key: "ArrowRight" });
  assert.equal(live.textContent, "Monday, Nov 30: 1 visitor.");
  chart.step(1);
  assert.equal(live.textContent, "Tuesday, Dec 1: 2 visitors.");
  plot.fire("keydown", { key: "Escape" });
  assert.equal(live.textContent, "");
  chart.step(-1);
  assert.match(live.textContent, /^Thursday, Dec 3: 4 visitors\.$/);
  plot.fire("blur");
  assert.equal(live.textContent, "");
  chart.step(1);
  chart.update(mk([1, 2, 3, 4]), { metric: "visitors", rangeId: "7d" });
  assert.equal(live.textContent, "");
});

test("mountChart without a parent keeps the live element unattached", () => {
  const doc = { createElement: fakeEl, defaultView: null };
  const plot = fakeEl();
  plot.ownerDocument = doc;
  const chart = mountChart(plot, null);
  chart.update(mk([1, 2]), { metric: "visitors", rangeId: "7d" });
  chart.step(1);
  assert.equal(chart.index(), 0);
});

test("hour axis labels follow the zone", () => {
  const d = Math.floor(Date.UTC(2026, 11, 3) / D);
  const hb = hourBuckets([], d, Date.UTC(2026, 11, 3, 10));
  const texts = (o) =>
    axisLabels(hb, "custom", { kind: "hour", ...o })
      .map((l) => l.text)
      .filter(Boolean);
  assert.deepEqual(texts({ zone: "utc" }), ["00:00", "06:00", "12:00", "18:00"]);
  assert.deepEqual(texts({ zone: "local", timeZone: "America/New_York" }), ["19:00", "01:00", "07:00", "13:00"]);
  assert.equal(
    axisLabels(hb, "custom", { kind: "hour", zone: "utc" }).every((l) => !l.end),
    true,
  );
});

test("custom range axis labels", () => {
  const five = axisLabels(mk([1, 2, 3, 4, 5]), "custom", { kind: "day" });
  assert.equal(
    five.every((l) => l.text && !l.end),
    true,
  );
  assert.equal(
    five.some((l) => l.text === "Today"),
    false,
  );
  const thirty = axisLabels(mk(Array(30).fill(1)), "custom", { kind: "day" });
  assert.deepEqual(
    thirty
      .map((l, i) => [i, !!l.text])
      .filter((x) => x[1])
      .map((x) => x[0]),
    [0, 7, 14, 21, 28],
  );
  assert.equal(
    thirty.some((l) => l.text === "Today"),
    false,
  );
  const months = axisLabels(
    mk([1, 2], (i) => Math.floor(Date.UTC(2026, 1 + i, 1) / D)),
    "custom",
    { kind: "month" },
  );
  assert.deepEqual(
    months.map((l) => l.text),
    ["Feb", "Mar"],
  );
  assert.equal(
    months.some((l) => l.end),
    false,
  );
});

test("chartLabel uses kind when given", () => {
  assert.match(chartLabel("Visitors", "custom", "month"), /each month\./);
  assert.match(chartLabel("Visitors", "custom", "hour"), /each hour \(UTC\)/);
  assert.match(chartLabel("Visitors", "custom"), /each day\./);
  assert.match(chartLabel("Visitors", "30d", "month"), /each month\./);
});

test("axisLabels for the note range label every 7th bar and have no end label", () => {
  const series = mk(Array(15).fill(1), (i) => Math.floor(Date.UTC(2026, 2, 4) / D) - 7 + i);
  const labels = axisLabels(series, "note");
  assert.deepEqual(
    labels.map((l) => l.text),
    ["Feb 25", "", "", "", "", "", "", "Mar 4", "", "", "", "", "", "", "Mar 11"],
  );
  assert.ok(labels.every((l) => !l.end));
});

// ---- note markers ----
function noteSetup() {
  const docListeners = {};
  const doc = {
    createElement: fakeEl,
    defaultView: null,
    activeElement: null,
    addEventListener: (t, f) => (docListeners[t] = f),
    removeEventListener: (t) => delete docListeners[t],
    fire: (t, e = {}) => docListeners[t]?.(e),
    listening: (t) => !!docListeners[t],
  };
  const plot = fakeEl();
  plot.ownerDocument = doc;
  const chart = mountChart(plot, null);
  return { doc, plot, chart, notes: () => plot.children[3].children };
}
const hrefOf = (d) => `/sites/demo?range=note&day=${d}`;

test("markers sit on the bar of the note for 7d and 30d", () => {
  for (const [rangeId, n] of [
    ["7d", 7],
    ["30d", 30],
  ]) {
    const { plot, chart, notes } = noteSetup();
    const series = mk(Array(n).fill(1));
    chart.update(series, {
      metric: "visitors",
      rangeId,
      notes: [
        { day: series[2].start, text: "a" },
        { day: series[n - 1].start + 50, text: "outside" },
        { day: series[0].start - 1, text: "before" },
      ],
      noteHref: hrefOf,
    });
    assert.equal(notes().length, 1);
    assert.equal(notes()[0].attrs["data-note-day"], String(series[2].start));
    assert.equal(notes()[0].style.gridColumn, "3");
    assert.equal(plot.children[3].style.gridTemplateColumns, `repeat(${n}, minmax(0, 1fr))`);
    assert.match(notes()[0].attrs["aria-label"], /^Note on [A-Z][a-z]{2} \d+: a$/);
  }
});

test("no markers for today, realtime, 12m or without notes", () => {
  const { chart, notes } = noteSetup();
  const series = mk([1, 2, 3]);
  const list = [{ day: series[1].start, text: "a" }];
  for (const rangeId of ["today", "realtime", "12m"]) {
    chart.update(series, { metric: "visitors", rangeId, notes: list });
    assert.equal(notes().length, 0);
  }
  chart.update(series, { metric: "visitors", rangeId: "7d" });
  assert.equal(notes().length, 0);
});

test("update replaces the markers", () => {
  const { chart, notes } = noteSetup();
  const series = mk(Array(7).fill(1));
  const all = series.map((b) => ({ day: b.start, text: "t" }));
  chart.update(series, { metric: "visitors", rangeId: "7d", notes: all });
  assert.equal(notes().length, 7);
  chart.update(series, { metric: "visitors", rangeId: "7d", notes: all.slice(0, 2) });
  assert.equal(notes().length, 2);
});

test("popover shows text as text and a link; click opens, Escape closes", () => {
  const { doc, chart, notes } = noteSetup();
  const series = mk(Array(7).fill(1));
  const evil = "<img src=x onerror=alert(1)>";
  chart.update(series, {
    metric: "visitors",
    rangeId: "7d",
    notes: [{ day: series[3].start, text: evil }],
    noteHref: hrefOf,
  });
  notes()[0].fire("click");
  assert.equal(notes().length, 2);
  const [date, text, link] = notes()[1].children;
  assert.equal(text.textContent, evil);
  assert.match(date.textContent, /^\d{4}-\d{2}-\d{2} UTC$/);
  assert.equal(link.textContent, "Show 7 days before and after");
  assert.equal(link.attrs.href, hrefOf(series[3].start));
  assert.match(link.attrs.href, /^\/sites\/[a-z0-9-]{1,64}\?/);
  doc.fire("keydown", { key: "Escape" });
  assert.equal(notes().length, 1);
  assert.equal(doc.listening("keydown"), false);
});

test("popover has no link without noteHref, closes on outside click, one at a time", () => {
  const { doc, chart, notes } = noteSetup();
  const series = mk(Array(7).fill(1));
  chart.update(series, {
    metric: "visitors",
    rangeId: "7d",
    notes: [
      { day: series[1].start, text: "a" },
      { day: series[4].start, text: "b" },
    ],
  });
  notes()[0].fire("click");
  assert.equal(notes()[1].children.length, 2);
  notes()[2].fire("click");
  assert.equal(notes().length, 3);
  doc.fire("pointerdown", { target: notes()[1] });
  assert.equal(notes().length, 3);
  doc.fire("pointerdown", { target: {} });
  assert.equal(notes().length, 2);
});

test("hover opens and pointer leave closes; pointer use on markers does not scrub", () => {
  const { plot, chart, notes } = noteSetup();
  const series = mk(Array(7).fill(1));
  chart.update(series, { metric: "visitors", rangeId: "7d", notes: [{ day: series[1].start, text: "a" }] });
  notes()[0].fire("pointerenter", {});
  assert.equal(notes().length, 2);
  notes()[0].fire("pointerleave", {});
  assert.equal(notes().length, 1);
  plot.fire("pointerdown", { target: notes()[0], clientX: 150 });
  plot.fire("pointermove", { target: notes()[0], clientX: 150 });
  assert.equal(chart.index(), null);
});
