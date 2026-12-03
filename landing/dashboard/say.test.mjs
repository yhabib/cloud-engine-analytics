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

test("subHtml lists the other four metrics", () => {
  const total = { views: 7000, sessions: 3000, visitors: 1225, bounces: 1260 };
  const html = subHtml(total, "visitors");
  assert.deepEqual([...html.matchAll(/data-metric="([^"]+)"/g)].map((m) => m[1]), ["views", "sessions", "views-per-session", "bounce-rate"]);
  assert.doesNotMatch(html, /data-metric="visitors"/);
  assert.equal(text(html), "7,000 page views3,000 sessions2.3 views per session42% bounce rate");
  assert.equal(html.match(/say-dot/g).length, 3);
  assert.match(subHtml(total, "views"), /data-metric="visitors"/);
});

test("subHtml for visitors has a bounce rate button, and reads a dash without sessions", () => {
  const total = { views: 7000, sessions: 3000, visitors: 1225, bounces: 1260 };
  assert.match(subHtml(total, "visitors"), /data-metric="bounce-rate"/);
  const none = { views: 0, sessions: 0, visitors: 0, bounces: 0 };
  const html = subHtml(none, "visitors");
  assert.match(html, /data-metric="bounce-rate"/);
  assert.match(text(html), /\u2013 bounce rate$/);
});

test("subHtml change against the period before", () => {
  const total = { views: 7000, sessions: 3000, visitors: 1225, bounces: 1260 };
  const base = subHtml(total, "visitors");
  assert.equal(subHtml(total, "visitors", { rangeId: "7d" }), base);
  assert.equal(subHtml(total, "visitors", { prior: null, rangeId: "7d" }), base);
  assert.equal(subHtml(total, "visitors", { prior: { views: 5, sessions: 5, visitors: 0 }, rangeId: "7d" }), base);
  const up = subHtml(total, "visitors", { prior: { views: 1, sessions: 1, visitors: 1075 }, rangeId: "30d" });
  assert.match(up, /^<span class="say-delta say-delta--up"><svg[^>]*aria-hidden="true" focusable="false">/);
  assert.match(up, /<span class="say-num">14% more than the 30 days before<\/span>/);
  assert.equal(text(up), "14% more than the 30 days before7,000 page views3,000 sessions2.3 views per session42% bounce rate");
  assert.equal(up.match(/data-metric="/g).length, 4);
  assert.match(up, /<\/span><span class="say-dot" aria-hidden="true"><\/span><button/);
  assert.equal(up.match(/say-dot/g).length, 4);
  const down = subHtml(total, "visitors", { prior: { views: 1, sessions: 1, visitors: 2450 }, rangeId: "30d" });
  assert.match(down, /say-delta--down/);
  assert.match(text(down), /^50% less than the 30 days before/);
  const p = { views: 1, sessions: 1, visitors: 1100 };
  assert.match(text(subHtml(total, "visitors", { prior: p, rangeId: "7d" })), /^11% more than the 7 days before/);
  assert.match(text(subHtml(total, "visitors", { prior: p, rangeId: "12m" })), /^11% more than the 12 months before/);
  assert.match(text(subHtml(total, "visitors", { prior: p })), /the 30 days before/);
});

test("subHtml change for views per session uses the ratio of each total", () => {
  const total = { views: 300, sessions: 100, visitors: 50 };
  const prior = { views: 100, sessions: 100, visitors: 50 };
  assert.match(text(subHtml(total, "views-per-session", { prior, rangeId: "30d" })), /^200% more than/);
  assert.match(text(subHtml(prior, "views-per-session", { prior: total, rangeId: "30d" })), /^67% less than/);
});

test("a change that rounds to 0% reads as more", () => {
  const total = { views: 1001, sessions: 1, visitors: 1 };
  const html = subHtml(total, "views", { prior: { views: 1000, sessions: 1, visitors: 1 }, rangeId: "30d" });
  assert.match(html, /say-delta--up/);
  assert.match(text(html), /^0% more than/);
  const lower = subHtml({ ...total, views: 999 }, "views", { prior: { views: 1000, sessions: 1, visitors: 1 }, rangeId: "30d" });
  assert.match(lower, /say-delta--up/);
  assert.match(text(lower), /^0% more than/);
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

test("break after the metric chip", () => {
  const range = sayHtml({ site: "landing", metric: "visitors", value: 9, rangeId: "30d", bucket: null });
  const day = sayHtml({ site: "landing", metric: "visitors", value: 9, rangeId: "30d", bucket: { start: DAY(2020, 12, 1) } });
  const month = sayHtml({ site: "landing", metric: "views", value: 9, rangeId: "12m", bucket: { start: DAY(2020, 11, 1) } });
  for (const [html, word] of [[range, "in"], [day, "on"], [month, "in"]]) {
    assert.equal(html.match(/<br/g).length, 1);
    assert.equal(html.match(/<br class="say-br">/g).length, 1);
    assert.match(html, new RegExp(`</button><br class="say-br"> ${word} `));
    assert.doesNotMatch(html, /(?:\s|<br[^>]*>)\.$/);
    assert.match(html, /\.$/);
  }
});

test("say.css hides the break below 900px", () => {
  const css = readStyle("say");
  assert.match(css, /\.dash \.say-br\s*\{[^}]*display:\s*inline/);
  const m = css.match(/@media \(max-width: (\d+(?:\.\d+)?)px\)\s*\{\s*\.dash \.say-br\s*\{\s*display:\s*none;/);
  assert.ok(m);
  assert.ok(Number(m[1]) < 900);
});

test("bounce rate sentence with a and an", () => {
  const say = (value, bucket = null, rangeId = "30d") => text(sayHtml({ site: "landing", metric: "bounce-rate", value, rangeId, bucket }));
  assert.equal(say(0.42), "landing had a 42% bounce rate in the last 30 days.");
  for (const [v, w] of [[0.08, "an 8%"], [0.11, "an 11%"], [0.18, "an 18%"], [0.8, "an 80%"], [0.85, "an 85%"], [0.89, "an 89%"], [0.01, "a 1%"], [0.1, "a 10%"], [0.9, "a 90%"], [0.12, "a 12%"], [1, "a 100%"], [0, "a 0%"]]) {
    assert.equal(say(v), `landing had ${w} bounce rate in the last 30 days.`);
  }
  assert.equal(say(0.4, { start: DAY(2020, 12, 1) }), "landing had a 40% bounce rate on Tuesday, Dec 1.");
  assert.equal(say(0.85, { start: DAY(2020, 11, 1) }, "12m"), "landing had an 85% bounce rate in November.");
});

test("bounce rate sentence without a value", () => {
  const html = sayHtml({ site: "landing", metric: "bounce-rate", value: null, rangeId: "30d", bucket: null });
  assert.equal(text(html), "landing had no bounce rate in the last 30 days.");
  assert.match(html, /class="say-num">no</);
  assert.equal(text(sayHtml({ site: "landing", metric: "bounce-rate", value: null, rangeId: "12m", bucket: { start: DAY(2020, 11, 1) } })), "landing had no bounce rate in November.");
});

test("article stays outside the chip and the site is still escaped", () => {
  const html = sayHtml({ site: "<b>", metric: "bounce-rate", value: 0.42, rangeId: "7d", bucket: null });
  assert.match(html, /had a <button type="button" class="say-tok" data-pick="metric"/);
  assert.match(html, /&lt;b&gt;/);
  assert.doesNotMatch(html, /<b>/);
  assert.doesNotMatch(sayHtml({ site: "a", metric: "views", value: 8, rangeId: "7d", bucket: null }), /had an? </);
});

test("subHtml bounce rate change", () => {
  const now = { views: 1, sessions: 10, visitors: 1, bounces: 5 };
  const up = subHtml(now, "bounce-rate", { prior: { views: 1, sessions: 10, visitors: 1, bounces: 4 }, rangeId: "30d" });
  assert.match(up, /say-delta--up/);
  assert.match(up, /25% more than the 30 days before/);
  const down = subHtml(now, "bounce-rate", { prior: { views: 1, sessions: 10, visitors: 1, bounces: 10 }, rangeId: "30d" });
  assert.match(down, /say-delta--down/);
  assert.match(down, /50% less than the 30 days before/);
});

test("subHtml shows no change when a bounce rate is null or zero", () => {
  const ok = { views: 1, sessions: 10, visitors: 1, bounces: 5 };
  const none = { views: 0, sessions: 0, visitors: 0, bounces: 0 };
  const opts = (prior) => ({ prior, rangeId: "30d" });
  assert.doesNotMatch(subHtml(none, "bounce-rate", opts(ok)), /say-delta/);
  assert.doesNotMatch(subHtml(ok, "bounce-rate", opts(none)), /say-delta/);
  assert.doesNotMatch(subHtml(ok, "bounce-rate", opts({ ...ok, bounces: 0 })), /say-delta/);
});
