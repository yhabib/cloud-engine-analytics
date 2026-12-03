import { test } from "node:test";
import assert from "node:assert/strict";
import { escape, lineChart, bar } from "./chart.js";

const mk = (n, f = (i) => i) =>
  Array.from({ length: n }, (_, i) => ({
    label: `D${i}`, start: i, views: f(i) * 3, sessions: f(i) * 2, visitors: f(i),
  }));

test("escape handles all five characters", () => {
  assert.equal(escape(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
  assert.equal(escape("plain"), "plain");
});

test("lineChart root, lines, no colours", () => {
  const svg = lineChart(mk(30), { title: "T" });
  assert.match(svg, /^<svg class="chart" viewBox="0 0 640 240" role="img" aria-label="[^"]+">/);
  assert.doesNotMatch(svg, /<svg[^>]*\s(width|height)=/);
  for (const m of ["views", "sessions", "visitors"]) {
    assert.equal(svg.split(`chart__line chart__line--${m}`).length - 1, 1);
  }
  assert.equal((svg.match(/<path /g) || []).length, 3);
  assert.doesNotMatch(svg, /style=|fill="#/);
  for (const c of ["chart__grid", "chart__axis", "chart__label"]) assert.ok(svg.includes(c));
});

test("lineChart respects metrics option", () => {
  const svg = lineChart(mk(3), { metrics: ["views"] });
  assert.equal((svg.match(/<path /g) || []).length, 1);
});

test("title and labels are escaped", () => {
  const b = mk(2);
  b[0].label = "<b>x</b>";
  const svg = lineChart(b, { title: `A&"B"` });
  assert.ok(svg.includes("<title>A&amp;&quot;B&quot;</title>"));
  assert.ok(svg.includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.ok(!svg.includes("<b>"));
});

test("nice maximum", () => {
  const b = [{ label: "a", start: 0, views: 87, sessions: 0, visitors: 0 }, { label: "b", start: 1, views: 1, sessions: 0, visitors: 0 }];
  assert.ok(lineChart(b).includes(">100<"));
  const c = [{ label: "a", start: 0, views: 101, sessions: 0, visitors: 0 }];
  assert.ok(lineChart(c).includes(">200<"));
  const d = [{ label: "a", start: 0, views: 3, sessions: 0, visitors: 0 }];
  assert.ok(lineChart(d).includes(">5<"));
});

test("grid has 3 to 5 lines", () => {
  for (const v of [0, 1, 2, 3, 7, 18, 87, 150, 400, 5000]) {
    const svg = lineChart([{ label: "a", start: 0, views: v, sessions: 0, visitors: 0 }]);
    const n = svg.split('class="chart__grid"').length - 1;
    assert.ok(n >= 3 && n <= 5, `${v}: ${n}`);
  }
});

test("x labels do not overlap at 30 buckets", () => {
  const svg = lineChart(mk(30));
  const xl = svg.match(/chart__label--x/g).length;
  assert.ok(xl >= 2 && xl <= 6);
  assert.ok(svg.includes(">D0<") && svg.includes(">D29<"));
});

test("empty array", () => {
  const svg = lineChart([]);
  assert.ok(svg.startsWith('<svg class="chart"'));
  assert.doesNotMatch(svg, /chart__line/);
});

test("one bucket", () => {
  const svg = lineChart(mk(1, () => 4));
  assert.equal((svg.match(/<path /g) || []).length, 3);
  assert.doesNotMatch(svg, /NaN/);
});

test("all zeros", () => {
  const svg = lineChart(mk(5, () => 0));
  assert.ok(svg.includes(">1<"));
  assert.doesNotMatch(svg, /NaN/);
  assert.equal((svg.match(/<path /g) || []).length, 3);
});

test("bar widths", () => {
  const w = (s) => s.match(/width="([\d.]+)"/)[1];
  assert.ok(bar(1, 2).startsWith('<svg class="chart__bar" viewBox="0 0 100 8" aria-hidden="true">'));
  assert.equal(w(bar(0, 10)), "0");
  assert.equal(w(bar(5, 10)), "50");
  assert.equal(w(bar(10, 10)), "100");
  assert.equal(w(bar(20, 10)), "100");
  assert.equal(w(bar(5, 0)), "0");
  assert.ok(bar(1, 2).includes('class="chart__bar-fill"'));
});
