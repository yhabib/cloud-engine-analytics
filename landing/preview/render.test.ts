import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.ts";

import {
  firstDataIndex,
  lineShape,
  niceMax,
  panelAxisLabels,
  panelDays,
  panelDayText,
  panelPoints,
  panelSeries,
  panelTotal,
  panelValues,
  renderPanel,
  renderPanelAxis,
  renderPanelHover,
  renderPanelRange,
  renderPanelTiles,
  scaleTop,
  showYouLabel,
  type PanelStats,
} from "./render.ts";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.ts";
import { build, trackerFile } from "../build.ts";

test("preview.css uses only tokens and no raw colour", () => {
  const css = readStyle("preview");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});

test("build outputs preview.js", { skip: !existsSync(trackerFile) }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "preview-"));
  try {
    await build(dir, {});
    assert.ok(existsSync(join(dir, "preview.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const today = 20794; // Monday, Dec 7, 2026
const panelStats = {
  from: today - 29,
  to: today,
  total: { views: 250, sessions: 100, visitors: 70, bounces: 80 },
  days: [
    { day: today, views: 20, sessions: 8, visitors: 14, bounces: 4 },
    { day: today - 4, views: 30, sessions: 17, visitors: 16, bounces: 8 },
    { day: today - 29, views: 200, sessions: 75, visitors: 40, bounces: 68 },
  ],
} satisfies PanelStats;
const zeroCounts = { views: 0, sessions: 0, visitors: 0, bounces: 0 };

test("panel days fill the UTC span and the week takes the last seven rows", () => {
  const month = panelDays(panelStats, "30d");
  const week = panelDays(panelStats, "7d");
  assert.deepEqual(
    month.map(({ day }) => day),
    Array.from({ length: 30 }, (_, index) => panelStats.from + index),
  );
  assert.equal(week.length, 7);
  assert.deepEqual(week, month.slice(-7));
  assert.deepEqual(week[0], { day: today - 6, ...zeroCounts });
  assert.deepEqual(week[2], panelStats.days[1]);
  assert.deepEqual(week[6], panelStats.days[0]);
  assert.deepEqual(panelDays({ to: today }, "30d"), []);
  assert.deepEqual(panelDays({ from: today }, "7d"), []);
  assert.deepEqual(panelDays(null, "30d"), []);
});

test("panel totals come from the month answer or the daily rows for the week", () => {
  assert.deepEqual(panelTotal({ total: panelStats.total }, "30d"), panelStats.total);
  assert.deepEqual(panelTotal(panelStats, "7d"), { views: 50, sessions: 25, visitors: 30, bounces: 12 });
  const partial = { views: "120", visitors: 1, bounces: NaN } as unknown as PanelStats["total"];
  assert.deepEqual(panelTotal({ total: partial }, "30d"), { ...zeroCounts, visitors: 1 });
  assert.deepEqual(panelTotal(undefined, "30d"), zeroCounts);
  assert.deepEqual(panelTotal(undefined, "7d"), zeroCounts);
});

test("panel values compute the metric of each day, and null when the bounce rate has no sessions", () => {
  const week = panelDays(panelStats, "7d");
  assert.deepEqual(panelValues(week, "visitors"), [0, 0, 16, 0, 0, 0, 14]);
  assert.deepEqual(panelValues(week, "views-per-session"), [0, 0, 30 / 17, 0, 0, 0, 20 / 8]);
  assert.deepEqual(panelValues(week, "bounce-rate"), [null, null, 8 / 17, null, null, null, 4 / 8]);
});

test("a day before the first stored day is a gap, and a day with no data after it is a zero", () => {
  const young = { ...panelStats, days: panelStats.days.slice(0, 2) };
  assert.equal(firstDataIndex(panelDays(young, "30d")), 25);
  assert.equal(firstDataIndex(panelDays({ from: today - 29, to: today, days: [] }, "30d")), -1);
  const week = panelSeries(young, "7d", "visitors");
  assert.equal(week.lead, 2);
  assert.deepEqual(week.values, [null, null, 16, 0, 0, 0, 14]);
  const month = panelSeries(young, "30d", "visitors");
  assert.equal(month.lead, 25);
  assert.deepEqual(month.values.slice(24), [null, 16, 0, 0, 0, 14]);
  // The first stored day is before the week: the week has no gap.
  assert.deepEqual(panelSeries(panelStats, "7d", "visitors").values, [0, 0, 16, 0, 0, 0, 14]);
  const none = panelSeries({ from: today - 29, to: today, days: [] }, "7d", "visitors");
  assert.equal(none.lead, 7);
  assert.deepEqual(none.values, Array(7).fill(null));
});

test("the scale top is a round number with a round half", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 7, 15, 16, 73, 400, 1225].map((max) => niceMax(max, true)),
    [2, 2, 2, 4, 4, 8, 16, 16, 80, 400, 1600],
  );
  assert.equal(niceMax(2.5, false), 3);
  assert.equal(scaleTop([null, 3, 1], "visitors"), 4);
  assert.equal(scaleTop([], "visitors"), 2);
  assert.equal(scaleTop([0.47, 0.9], "bounce-rate"), 1);
  assert.equal(scaleTop([0.2], "bounce-rate"), 0.2);
  assert.equal(scaleTop([1.4, 2.5], "views-per-session"), 3);
});

test("points sit in the middle of each day, in percent of the plot", () => {
  assert.deepEqual(panelPoints([null, 4, 0, 2], 4), [null, { x: 37.5, y: 0 }, { x: 62.5, y: 100 }, { x: 87.5, y: 50 }]);
  assert.deepEqual(panelPoints([9], 4), [{ x: 50, y: 0 }]);
  assert.deepEqual(panelPoints([1], 0), [{ x: 50, y: 100 }]);
});

test("the line has a dotted last segment, an area for each run, and dots for few points", () => {
  const shape = lineShape(panelPoints([null, 4, 0, 2], 4));
  assert.equal(shape.line, "M375 0L625 100");
  assert.equal(shape.dotted, "M625 100L875 50");
  assert.equal(shape.area, "M375 100L375 0L625 100L875 50L875 100Z");
  assert.deepEqual(shape.dots, [1, 2, 3]);
  const many = lineShape(panelPoints([1, 2, 3, 4, 5, 6, 7], 8));
  assert.deepEqual(many.dots, []);
  assert.equal(many.line.split("L").length, 6);
  assert.match(many.dotted, /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
  // One point only: a dot, no line and no area.
  assert.deepEqual(lineShape(panelPoints([null, null, 3], 4)), { line: "", dotted: "", area: "", dots: [2] });
  // A first day that stands before today: the dotted segment shows it, and it gets a dot.
  const two = lineShape(panelPoints([null, 2, 1], 2));
  assert.equal(two.line, "");
  assert.deepEqual(two.dots, [1, 2]);
  assert.deepEqual(lineShape([]), { line: "", dotted: "", area: "", dots: [] });
});

test("panel tiles show the five totals in order and only press the selected metric", () => {
  const tiles = String(renderPanelTiles(panelTotal(panelStats, "30d"), "sessions"));
  assert.deepEqual(
    [
      ...tiles.matchAll(
        /<button type="button" class="land-panel-tile" data-metric="([^"]+)" aria-pressed="([^"]+)"><span>([^<]+)<\/span><strong>([^<]+)<\/strong><\/button>/g,
      ),
    ].map(([, id, pressed, label, value]) => [id, pressed, label, value]),
    [
      ["visitors", "false", "Visitors", "70"],
      ["views", "false", "Page views", "250"],
      ["sessions", "true", "Sessions", "100"],
      ["views-per-session", "false", "Views per session", "2.5"],
      ["bounce-rate", "false", "Bounce rate", "80%"],
    ],
  );
  assert.match(String(renderPanelTiles(zeroCounts, "bounce-rate")), /<span>Bounce rate<\/span><strong>–<\/strong>/);
  assert.equal(String(renderPanelTiles(null, "visitors")).match(/<strong>–<\/strong>/g)?.length, 5);
});

test("panel range buttons show their pressed state", () => {
  for (const range of ["7d", "30d"] as const) {
    const buttons = String(renderPanelRange(range));
    assert.match(buttons, new RegExp(`data-range="7d" aria-pressed="${range === "7d"}">7 days</button>`));
    assert.match(buttons, new RegExp(`data-range="30d" aria-pressed="${range === "30d"}">30 days</button>`));
  }
});

test("the axis has the labels of the dashboard", () => {
  const week = panelDays(panelStats, "7d");
  assert.deepEqual(panelAxisLabels(week, "7d"), ["Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Today"]);
  const month = panelAxisLabels(panelDays(panelStats, "30d"), "30d");
  assert.deepEqual(
    month.flatMap((label, i) => (label ? [[i, label]] : [])),
    [
      [0, "Nov 8"],
      [7, "Nov 15"],
      [14, "Nov 22"],
      [21, "Nov 29"],
      [29, "Today"],
    ],
  );
  const axis = String(renderPanelAxis(week, "7d"));
  assert.match(axis, /^<span class="land-panel-axis-label" style="left:0%">Tue<\/span>/);
  assert.match(axis, /<span class="land-panel-axis-label" style="left:14\.29%">Wed<\/span>/);
  assert.match(axis, /<span class="land-panel-axis-label land-panel-axis-label--end">Today<\/span>$/);
  assert.equal(String(renderPanelAxis([], "7d")), "");
});

test("the hover layer shows the guide, the point and the tip of one day", () => {
  const { days, values } = panelSeries(panelStats, "7d", "visitors");
  const mid = String(renderPanelHover(days, values, "visitors", 2));
  assert.match(mid, /<i class="land-panel-guide" style="left:35\.71%"><\/i>/);
  assert.match(mid, /<i class="land-panel-dot land-panel-dot--on" style="left:35\.71%;top:0%"><\/i>/);
  assert.match(mid, /<div class="land-panel-tip" style="left:35\.71%">/);
  assert.match(mid, /<span class="land-panel-tip-date">Thursday, Dec 3<\/span>/);
  assert.match(mid, /<b>16<\/b> <span>visitors<\/span>/);
  assert.doesNotMatch(mid, /Today so far/);
  const last = String(renderPanelHover(days, values, "visitors", 6));
  assert.match(last, /class="land-panel-tip land-panel-tip--left"/);
  assert.match(last, /<span class="land-panel-tip-note">Today so far<\/span>/);
  const none = String(renderPanelHover(days, panelValues(days, "bounce-rate"), "bounce-rate", 0));
  assert.match(none, /<span>No data<\/span>/);
  assert.doesNotMatch(none, /land-panel-dot/);
  assert.equal(String(renderPanelHover(days, values, "visitors", 9)), "");
  assert.equal(panelDayText(days[2], 16, "visitors"), "Thursday, Dec 3: 16 visitors.");
  assert.equal(panelDayText(days[2], 1, "views"), "Thursday, Dec 3: 1 page view.");
  assert.equal(panelDayText(days[2], 8 / 17, "bounce-rate"), "Thursday, Dec 3: 47% bounce rate.");
  assert.equal(panelDayText(days[0], null, "bounce-rate"), "Tuesday, Dec 1: no data.");
});

test("the full panel shows the tiles, the line chart and the axis of the range", () => {
  const rendered = renderPanel(panelStats, { range: "7d", metric: "views", you: true });
  assert.ok(isHtml(rendered));
  const markup = String(rendered);
  assert.match(
    markup,
    /<span class="land-panel-live"><i class="land-live-dot" aria-hidden="true"><\/i>Live\. The real numbers of this page\.<\/span>/,
  );
  assert.match(markup, /class="land-panel-range" role="group" aria-label="Range"/);
  assert.doesNotMatch(markup, /land-panel-sentence|This page had/);
  assert.match(markup, /data-metric="views" aria-pressed="true"><span>Page views<\/span><strong>50<\/strong>/);
  assert.match(
    markup,
    /class="land-panel-chart" tabindex="0" role="group" aria-label="Page views of this page for each day\. Use the arrow keys to read a day\."/,
  );
  assert.deepEqual(
    [
      ...markup.matchAll(
        /class="land-panel-grid land-panel-grid--(\w+)"><span class="land-panel-grid-label">([^<]*)<\/span>/g,
      ),
    ].map(([, at, label]) => [at, label]),
    [
      ["top", "30"],
      ["half", "15"],
      ["zero", "0"],
    ],
  );
  assert.match(markup, /<path class="land-panel-area" d="M71\.4 100L/);
  assert.match(markup, /<path class="land-panel-line" d="M71\.4 100L214\.3 100L357\.1 0L/);
  assert.match(markup, /<path class="land-panel-line land-panel-line--partial" d="M785\.7 100L928\.6 33\.33"/);
  assert.match(markup, /<span class="land-panel-you" style="top:33\.33%">you<span class="land-panel-you-rest">/);
  assert.match(markup, /<div class="land-panel-hover"><\/div>/);
  assert.match(markup, /land-panel-axis-label--end">Today<\/span>/);
  assert.match(markup, /<p class="land-sr land-panel-say" aria-live="polite"><\/p>/);
  assert.doesNotMatch(markup, /land-panel-note/);

  const month = String(renderPanel(panelStats, { range: "30d", metric: "visitors" }));
  assert.match(month, /style="left:0%">Nov 8<\/span>/);
  assert.doesNotMatch(month, /class="land-panel-you"/);
  assert.match(month, /<strong>70<\/strong>/);
});

test("the panel says why a part of the plot has no line", () => {
  const young = { ...panelStats, days: panelStats.days.slice(0, 2) };
  const month = String(renderPanel(young, { range: "30d", metric: "visitors" }));
  assert.match(month, /<span class="land-panel-note land-panel-note--wide">No data before Dec 3<\/span>/);
  const week = String(renderPanel(young, { range: "7d", metric: "visitors" }));
  assert.match(week, /<span class="land-panel-note land-panel-note--lead">No data before Dec 3<\/span>/);
  // One day before the first stored day has no room for the note.
  const late = { ...panelStats, days: [{ day: today - 5, views: 1, sessions: 1, visitors: 1, bounces: 1 }] };
  assert.doesNotMatch(String(renderPanel(late, { range: "7d", metric: "visitors" })), /land-panel-note/);
});

test("the panel is complete with no data, before the numbers arrive, and when they do not arrive", () => {
  const parts = ["land-panel-top", "land-panel-tiles", "land-panel-chart", "land-panel-plot", "land-panel-axis-track"];
  const empty = String(
    renderPanel({ from: today - 29, to: today, total: zeroCounts, days: [] }, { range: "7d", metric: "visitors" }),
  );
  const loading = String(renderPanel(null, { range: "7d", metric: "visitors", status: "loading" }));
  const failed = String(renderPanel(null, { range: "7d", metric: "visitors", status: "failed" }));
  for (const markup of [empty, loading, failed]) {
    for (const part of parts) assert.ok(markup.includes(`class="${part}"`), part);
    assert.equal(markup.match(/class="land-panel-tile"/g)?.length, 5);
    assert.equal(markup.match(/class="land-panel-grid /g)?.length, 3);
    assert.doesNotMatch(markup, /<path|land-panel-you|NaN|undefined/);
  }
  assert.match(empty, /<span>Visitors<\/span><strong>0<\/strong>/);
  assert.match(empty, /<span class="land-panel-note">No data yet\.<\/span>/);
  assert.match(empty, /--end">Today<\/span>/);
  assert.match(loading, /<span>Visitors<\/span><strong>–<\/strong>/);
  assert.doesNotMatch(loading, /land-panel-note|Today/);
  // build.ts puts the frame in the page: it has no inline style, and no "%" that looks like a placeholder.
  assert.doesNotMatch(loading, /style=|%/);
  assert.match(failed, /<span class="land-panel-live">The numbers of this page are not available now\.<\/span>/);
  assert.doesNotMatch(failed, /Live\./);
  assert.match(failed, /<strong>–<\/strong>/);
});

test("the you label only shows for an eligible visitor on a public host", () => {
  const env = { hostname: "analytics.example.com", todayVisitors: 1 };
  assert.equal(showYouLabel(env), true);
  assert.equal(showYouLabel({ ...env, webdriver: true }), false);
  assert.equal(showYouLabel({ ...env, ignore: "true" }), false);
  for (const hostname of ["", "localhost", "127.0.0.1", "sub.localhost", "0.0.0.0", "::1", "[::1]"]) {
    assert.equal(showYouLabel({ ...env, hostname }), false, hostname);
  }
  assert.equal(showYouLabel({ ...env, todayVisitors: 0 }), false);
});
