import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { renderChart, renderPreview, renderSentence, renderDaySentence, barPercents, dailyVisitors } from "./render.ts";
import {
  panelDays,
  panelTotal,
  panelValues,
  renderLiveNow,
  renderPanel,
  renderPanelAxis,
  renderPanelBars,
  renderPanelDaySentence,
  renderPanelRange,
  renderPanelSentence,
  renderPanelTiles,
  showYouLabel,
  type PanelMetric,
  type PanelRange,
  type PanelStats,
} from "./render.ts";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.ts";
import { build, trackerFile } from "../build.ts";

const stats = {
  from: 100,
  to: 129,
  total: { visitors: 1225 },
  days: [
    { day: 129, visitors: 8 },
    { day: 100, visitors: 4 },
  ],
};

test("sentence plural, singular and grouping", () => {
  assert.equal(String(renderSentence(1225)), "This page had <b>1,225 visitors</b> in the last 30 days.");
  assert.equal(String(renderSentence(1)), "This page had <b>1 visitor</b> in the last 30 days.");
});

test("day sentence", () => {
  // day 20790 is Thursday, 2026-12-03
  assert.equal(String(renderDaySentence(52, 20790)), "This page had <b>52 visitors</b> on Thursday, Dec 3.");
  assert.match(String(renderDaySentence(1, 20790)), /<b>1 visitor<\/b>/);
});

test("bars: 30, missing days 0, heights relative to the max", () => {
  const v = dailyVisitors(stats);
  assert.equal(v.length, 30);
  assert.equal(v[0], 4);
  assert.equal(v[29], 8);
  assert.equal(v[5], 0);
  const p = barPercents(v);
  assert.equal(p[29], 100);
  assert.equal(p[0], 50);
  assert.equal(p[5], 0);
  const html = String(renderPreview(stats));
  assert.equal(html.split('class="land-traffic-bar"').length - 1, 30);
  assert.ok(html.includes('style="height:100%"'));
  assert.ok(html.includes('style="height:50%"'));
});

test("markup attributes", () => {
  const html = String(renderPreview(stats));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(
    html.includes(
      'tabindex="0" role="img" aria-label="Visitors of this page for each day. Use the arrow keys to read a day."',
    ),
  );
});

test("outside values are escaped", () => {
  assert.ok(!String(renderSentence("<x>")).includes("<x>"));
  assert.ok(!String(renderDaySentence(1, "<x>")).includes("<x>"));
});

test("render functions return an Html", () => {
  for (const r of [renderSentence(1), renderDaySentence(1, 20790), renderChart([1, 2]), renderPreview(stats)])
    assert.ok(isHtml(r));
});

test("preview.css uses only tokens and no raw colour", () => {
  const css = readStyle("preview");
  const tokens = tokenNames();
  // --i is the index of a bar, set inline on each bar by the markup; it is no token.
  for (const v of usedVars(css)) assert.ok(v === "--i" || tokens.has(v), v);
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

test("panel values compute each day's metric and use zero when bounce rate is missing", () => {
  const week = panelDays(panelStats, "7d");
  assert.deepEqual(panelValues(week, "visitors"), [0, 0, 16, 0, 0, 0, 14]);
  assert.deepEqual(panelValues(week, "views-per-session"), [0, 0, 30 / 17, 0, 0, 0, 20 / 8]);
  assert.deepEqual(panelValues(week, "bounce-rate"), [0, 0, 8 / 17, 0, 0, 0, 4 / 8]);
});

test("panel sentences show all five metrics over both ranges", () => {
  const chips: Record<PanelRange, Record<PanelMetric, string>> = {
    "7d": {
      visitors: "<b>30 visitors</b>",
      views: "<b>50 page views</b>",
      sessions: "<b>25 sessions</b>",
      "views-per-session": "<b>2.0 views per session</b>",
      "bounce-rate": "a <b>48% bounce rate</b>",
    },
    "30d": {
      visitors: "<b>70 visitors</b>",
      views: "<b>250 page views</b>",
      sessions: "<b>100 sessions</b>",
      "views-per-session": "<b>2.5 views per session</b>",
      "bounce-rate": "an <b>80% bounce rate</b>",
    },
  };
  for (const range of ["7d", "30d"] as const) {
    const total = panelTotal(panelStats, range);
    for (const [metric, chip] of Object.entries(chips[range])) {
      assert.equal(
        String(renderPanelSentence(total, metric as PanelMetric, range)),
        `This page had ${chip} in the <b>last ${range === "7d" ? 7 : 30} days</b>.`,
      );
    }
  }
});

test("panel sentences use singular units and the article follows the rounded bounce rate", () => {
  const one = { views: 1, sessions: 1, visitors: 1, bounces: 0 };
  assert.match(String(renderPanelSentence(one, "visitors", "7d")), /<b>1 visitor<\/b>/);
  assert.match(String(renderPanelSentence(one, "views", "7d")), /<b>1 page view<\/b>/);
  assert.match(String(renderPanelSentence(one, "sessions", "7d")), /<b>1 session<\/b>/);
  for (const bounces of [8, 11, 18, 89]) {
    const total = { ...one, sessions: 1000, bounces: bounces * 10 - 1 };
    assert.match(
      String(renderPanelSentence(total, "bounce-rate", "7d")),
      new RegExp(`an <b>${bounces}% bounce rate</b>`),
    );
  }
  assert.equal(
    String(renderPanelSentence(zeroCounts, "bounce-rate", "7d")),
    "This page had <b>no bounce rate</b> in the <b>last 7 days</b>.",
  );
});

test("panel day sentences use the selected metric and the UTC date", () => {
  const day = panelStats.days[1];
  assert.equal(String(renderPanelDaySentence(day, "visitors")), "This page had <b>16 visitors</b> on Thursday, Dec 3.");
  assert.equal(
    String(renderPanelDaySentence(day, "bounce-rate")),
    "This page had a <b>47% bounce rate</b> on Thursday, Dec 3.",
  );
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
});

test("panel range buttons show their shortcut and pressed state", () => {
  for (const range of ["7d", "30d"] as const) {
    const buttons = String(renderPanelRange(range));
    assert.match(buttons, new RegExp(`data-range="7d" aria-pressed="${range === "7d"}">7 days<kbd>W</kbd>`));
    assert.match(buttons, new RegExp(`data-range="30d" aria-pressed="${range === "30d"}">30 days<kbd>T</kbd>`));
  }
});

test("panel bars round heights and mark only the last bar as today", () => {
  const values = [0, 3, 1];
  const bars = [
    '<div class="land-panel-bar" style="height:0%;--i:0"></div>',
    '<div class="land-panel-bar" style="height:100%;--i:1"></div>',
    '<div class="land-panel-bar land-panel-bar--today" style="height:33.33%;--i:2">',
  ].join("");
  assert.equal(String(renderPanelBars(values, false)), `${bars}</div>`);
  const you = '<span class="land-panel-you">you<span class="land-panel-you-rest"> are in this bar</span></span>';
  assert.equal(String(renderPanelBars(values, true)), `${bars}${you}</div>`);
  assert.equal(String(renderPanelBars([], true)), "");
});

test("the full panel shows the selected range and chart with a UTC axis", () => {
  const rendered = renderPanel(panelStats, { range: "7d", metric: "views", you: true });
  assert.ok(isHtml(rendered));
  const markup = String(rendered);
  assert.match(
    markup,
    /<span class="land-panel-live"><i class="land-live-dot" aria-hidden="true"><\/i>Live\. The real numbers of this page\.<\/span>/,
  );
  assert.match(markup, /class="land-panel-range" role="group" aria-label="Range"/);
  assert.match(markup, /class="land-panel-sentence" aria-live="polite">This page had <b>50 page views<\/b>/);
  assert.match(
    markup,
    /class="land-panel-chart" tabindex="0" role="img" aria-label="Page views of this page for each day\. Use the arrow keys to read a day\."/,
  );
  assert.match(markup, /class="land-panel-bars land-panel-bars--grow"/);
  assert.equal(markup.match(/class="land-panel-bar\b/g)?.length, 7);
  assert.match(
    markup,
    /class="land-panel-bar land-panel-bar--today" style="height:66\.67%;--i:6"><span class="land-panel-you">/,
  );
  assert.equal(String(renderPanelAxis(today - 6)), "<span>Dec 1</span><span>Today</span>");
  assert.match(markup, /class="land-panel-axis"><span>Dec 1<\/span><span>Today<\/span>/);

  const month = String(renderPanel(panelStats, { range: "30d", metric: "visitors", you: false }));
  assert.equal(month.match(/class="land-panel-bar\b/g)?.length, 30);
  assert.match(month, /class="land-panel-axis"><span>Nov 8<\/span><span>Today<\/span>/);
  assert.doesNotMatch(month, /class="land-panel-you"/);
  assert.match(
    String(renderPanel(undefined, { range: "7d", metric: "visitors", you: false })),
    /<span><\/span><span>Today<\/span>/,
  );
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

test("live now formats the visitor count and returns empty Html for invalid counts", () => {
  const dot = '<i class="land-live-dot" aria-hidden="true"></i>';
  assert.equal(String(renderLiveNow(1)), `${dot}1 visitor now`);
  assert.equal(String(renderLiveNow(3)), `${dot}3 visitors now`);
  assert.equal(String(renderLiveNow(1200)), `${dot}1,200 visitors now`);
  for (const count of [0, -1, NaN, Infinity, 0.5]) {
    const rendered = renderLiveNow(count);
    assert.ok(isHtml(rendered));
    assert.equal(String(rendered), "");
  }
});
