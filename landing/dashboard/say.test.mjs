import test from "node:test";
import assert from "node:assert/strict";
import { sayHtml, subHtml } from "./say.js";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";

const DAY = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;
const text = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

test("sentence for each metric and range", () => {
  const cases = [
    ["visitors", 1225, "7d", "landing had 1,225 visitors in the last 7 days."],
    ["views", 3000, "30d", "landing had 3,000 page views in the last 30 days."],
    ["sessions", 40, "12m", "landing had 40 sessions in the last 12 months."],
    ["views-per-session", 2.26, "30d", "landing had 2.3 views per session in the last 30 days."],
  ];
  for (const [metric, value, rangeId, want] of cases) {
    assert.equal(text(sayHtml({ site: "landing", metric, value, rangeId, bucket: null })), want);
  }
});

test("three buttons with menu attributes", () => {
  const html = sayHtml({ site: "a", metric: "views", value: 5, rangeId: "7d", bucket: null });
  for (const p of ["site", "metric", "range"]) assert.match(html, new RegExp(`data-pick="${p}"`));
  assert.equal(html.match(/aria-haspopup="menu"/g).length, 3);
  assert.equal(html.match(/aria-expanded="false"/g).length, 3);
  assert.match(html, /class="say-num">5</);
});

test("singular units", () => {
  assert.match(text(sayHtml({ site: "a", metric: "visitors", value: 1, rangeId: "7d", bucket: null })), /had 1 visitor in/);
  assert.match(text(sayHtml({ site: "a", metric: "views", value: 1, rangeId: "7d", bucket: null })), /1 page view in/);
  assert.match(text(sayHtml({ site: "a", metric: "sessions", value: 1, rangeId: "7d", bucket: null })), /1 session in/);
});

test("day bucket", () => {
  const html = sayHtml({ site: "landing", metric: "visitors", value: 63, rangeId: "30d", bucket: { start: DAY(2020, 12, 1) } });
  assert.equal(text(html), "landing had 63 visitors on Tuesday, Dec 1.");
  assert.doesNotMatch(html, /data-pick="range"/);
});

test("month bucket", () => {
  const html = sayHtml({ site: "landing", metric: "views", value: 9, rangeId: "12m", bucket: { start: DAY(2020, 11, 1) } });
  assert.equal(text(html), "landing had 9 page views in November.");
  assert.doesNotMatch(html, /data-pick="range"/);
});

test("escapes the site", () => {
  const html = sayHtml({ site: '<img src=x onerror="1">&', metric: "views", value: 2, rangeId: "7d", bucket: null });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=x onerror=&quot;1&quot;&gt;&amp;/);
});

test("subHtml lists the other three metrics", () => {
  const total = { views: 7000, sessions: 3000, visitors: 1225 };
  const html = subHtml(total, "visitors");
  assert.deepEqual([...html.matchAll(/data-metric="([^"]+)"/g)].map((m) => m[1]), ["views", "sessions", "views-per-session"]);
  assert.doesNotMatch(html, /data-metric="visitors"/);
  assert.equal(text(html), "7,000 page views3,000 sessions2.3 views per session");
  assert.equal(html.match(/say-dot/g).length, 2);
  assert.doesNotMatch(html, /%/);
  assert.match(subHtml(total, "views"), /data-metric="visitors"/);
});

test("say.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("say");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `${v} is not declared`);
  assert.equal(hasRawColor(css), false);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test("say.css rules start with .dash and use the class prefixes", () => {
  const css = readStyle("say").replace(/\/\*[\s\S]*?\*\//g, "");
  const sels = [...css.matchAll(/(?:^|})\s*([^{}@]+)\{/g)].map((m) => m[1]).flatMap((s) => s.split(","));
  for (const s of sels) assert.match(s.trim(), /^\.dash \.(say|pick|keys)-/);
});
