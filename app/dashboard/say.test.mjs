import test from "node:test";
import assert from "node:assert/strict";
import { sayHtml, pageTitle } from "./say.js";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";
import { Html } from "@cloud-engine-analytics/shared/ui/html.ts";

const DAY = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;
const text = (html) =>
  String(html)
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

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
  const html = String(sayHtml({ site: "a", metric: "views", value: 5, rangeId: "7d", bucket: null }));
  for (const p of ["site", "metric", "range"]) assert.match(html, new RegExp(`data-pick="${p}"`));
  assert.equal(html.match(/aria-haspopup="menu"/g).length, 3);
  assert.equal(html.match(/aria-expanded="false"/g).length, 3);
  assert.match(html, /class="say-num">5</);
});

test("singular units", () => {
  assert.match(
    text(sayHtml({ site: "a", metric: "visitors", value: 1, rangeId: "7d", bucket: null })),
    /had 1 visitor in/,
  );
  assert.match(text(sayHtml({ site: "a", metric: "views", value: 1, rangeId: "7d", bucket: null })), /1 page view in/);
  assert.match(text(sayHtml({ site: "a", metric: "sessions", value: 1, rangeId: "7d", bucket: null })), /1 session in/);
});

test("day bucket", () => {
  const html = sayHtml({
    site: "landing",
    metric: "visitors",
    value: 63,
    rangeId: "30d",
    bucket: { start: DAY(2020, 12, 1) },
  });
  assert.equal(text(html), "landing had 63 visitors on Tuesday, Dec 1.");
  assert.doesNotMatch(String(html), /data-pick="range"/);
});

test("month bucket", () => {
  const html = sayHtml({
    site: "landing",
    metric: "views",
    value: 9,
    rangeId: "12m",
    bucket: { start: DAY(2020, 11, 1) },
  });
  assert.equal(text(html), "landing had 9 page views in November.");
  assert.doesNotMatch(String(html), /data-pick="range"/);
});

test("escapes the site", () => {
  const html = String(
    sayHtml({ site: '<img src=x onerror="1">&', metric: "views", value: 2, rangeId: "7d", bucket: null }),
  );
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=x onerror=&quot;1&quot;&gt;&amp;/);
});

test("returns Html with the site and bucket label escaped", () => {
  const sentence = sayHtml({
    site: "<img src=x onerror=alert(1)>",
    metric: "views",
    value: 2,
    rangeId: "realtime",
    bucket: { minute: 1, label: "<b>14:05</b>" },
  });
  assert.ok(sentence instanceof Html);
  const markup = String(sentence);
  assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(markup, /at &lt;b&gt;14:05&lt;\/b&gt; UTC/);
  assert.doesNotMatch(markup, /<img|<\/?b>/);
});

test("say.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("say");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `${v} is not declared`);
  assert.equal(hasRawColor(css), false);
  assert.ok(cssRules(css).some((r) => r.media === "(prefers-reduced-motion: reduce)"));
});

test("say.css rules start with .dash and use the class prefixes", () => {
  for (const { selectors } of cssRules(readStyle("say"))) {
    for (const s of selectors) assert.match(s, /^\.dash \.(say|pick|keys)-/);
  }
});

test("break after the metric chip", () => {
  const range = sayHtml({ site: "landing", metric: "visitors", value: 9, rangeId: "30d", bucket: null });
  const day = sayHtml({
    site: "landing",
    metric: "visitors",
    value: 9,
    rangeId: "30d",
    bucket: { start: DAY(2020, 12, 1) },
  });
  const month = sayHtml({
    site: "landing",
    metric: "views",
    value: 9,
    rangeId: "12m",
    bucket: { start: DAY(2020, 11, 1) },
  });
  for (const [sentence, word] of [
    [range, "in"],
    [day, "on"],
    [month, "in"],
  ]) {
    const html = String(sentence);
    assert.equal(html.match(/<br/g).length, 1);
    assert.equal(html.match(/<br class="say-br">/g).length, 1);
    assert.match(html, new RegExp(`</button><br class="say-br"> ${word} `));
    assert.doesNotMatch(html, /(?:\s|<br[^>]*>)\.$/);
    assert.match(html, /\.$/);
  }
});

test("say.css hides the break below 900px", () => {
  const rules = cssRules(readStyle("say")).filter((r) => r.selectors.includes(".dash .say-br"));
  assert.equal(rules.find((r) => r.media === null)?.decls.display, "inline");
  const m = rules.find((r) => r.media?.startsWith("(max-width:") && r.decls.display === "none");
  assert.ok(m);
  assert.ok(parseFloat(m.media.match(/max-width:\s*([\d.]+)px/)[1]) < 900);
});

test("bounce rate sentence with a and an", () => {
  const say = (value, bucket = null, rangeId = "30d") =>
    text(sayHtml({ site: "landing", metric: "bounce-rate", value, rangeId, bucket }));
  assert.equal(say(0.42), "landing had a 42% bounce rate in the last 30 days.");
  for (const [v, w] of [
    [0.08, "an 8%"],
    [0.11, "an 11%"],
    [0.18, "an 18%"],
    [0.8, "an 80%"],
    [0.85, "an 85%"],
    [0.89, "an 89%"],
    [0.01, "a 1%"],
    [0.1, "a 10%"],
    [0.9, "a 90%"],
    [0.12, "a 12%"],
    [1, "a 100%"],
    [0, "a 0%"],
  ]) {
    assert.equal(say(v), `landing had ${w} bounce rate in the last 30 days.`);
  }
  assert.equal(say(0.4, { start: DAY(2020, 12, 1) }), "landing had a 40% bounce rate on Tuesday, Dec 1.");
  assert.equal(say(0.85, { start: DAY(2020, 11, 1) }, "12m"), "landing had an 85% bounce rate in November.");
});

test("bounce rate sentence without a value", () => {
  const html = sayHtml({ site: "landing", metric: "bounce-rate", value: null, rangeId: "30d", bucket: null });
  assert.equal(text(html), "landing had no bounce rate in the last 30 days.");
  assert.match(String(html), /class="say-num">no</);
  assert.equal(
    text(
      sayHtml({
        site: "landing",
        metric: "bounce-rate",
        value: null,
        rangeId: "12m",
        bucket: { start: DAY(2020, 11, 1) },
      }),
    ),
    "landing had no bounce rate in November.",
  );
});

test("article stays outside the chip and the site is still escaped", () => {
  const html = String(sayHtml({ site: "<b>", metric: "bounce-rate", value: 0.42, rangeId: "7d", bucket: null }));
  assert.match(html, /had a <button type="button" class="say-tok" data-pick="metric"/);
  assert.match(html, /&lt;b&gt;/);
  assert.doesNotMatch(html, /<b>/);
  assert.doesNotMatch(
    String(sayHtml({ site: "a", metric: "views", value: 8, rangeId: "7d", bucket: null })),
    /had an? </,
  );
});

test("sentences of the new ranges", () => {
  const say = (rangeId) => text(sayHtml({ site: "a", metric: "views", value: 5, rangeId, bucket: null }));
  assert.equal(say("today"), "a had 5 page views today.");
  assert.equal(say("yesterday"), "a had 5 page views yesterday.");
  assert.equal(say("mtd"), "a had 5 page views this month.");
  assert.equal(say("realtime"), "a had 5 page views so far today.");
  assert.equal(say("7d"), "a had 5 page views in the last 7 days.");
});

test("hour and minute scrub text", () => {
  const say = (bucket, rangeId) => text(sayHtml({ site: "a", metric: "views", value: 5, rangeId, bucket }));
  assert.equal(
    say({ start: 100, hour: 100 * 24 + 14, label: "14:00" }, "today"),
    "a had 5 page views from 14:00 to 15:00 UTC.",
  );
  assert.equal(
    say({ start: 100, hour: 100 * 24 + 23, label: "23:00" }, "today"),
    "a had 5 page views from 23:00 to 00:00 UTC.",
  );
  assert.equal(say({ minute: 1, label: "14:05" }, "realtime"), "a had 5 page views at 14:05 UTC.");
});

test("say.css styles the what-changed sentence", () => {
  const selectors = new Set(cssRules(readStyle("say")).flatMap((r) => r.selectors));
  for (const sel of [".say-change", ".say-change[hidden]", ".say-change-key", ".say-change-num"]) {
    assert.ok(selectors.has(`.dash ${sel}`), `${sel} has no rule`);
  }
});

test("pageTitle names the site and the range", () => {
  assert.equal(pageTitle({ site: "docs", rangeId: "7d" }), "docs \u00b7 Last 7 days");
  assert.equal(pageTitle({ site: "docs", rangeId: "realtime" }), "docs \u00b7 Realtime");
  assert.equal(pageTitle({ site: "docs", rangeId: "nope" }), "docs \u00b7 Last 30 days");
  assert.equal(pageTitle({}), "Dashboard");
  assert.equal(pageTitle(), "Dashboard");
});

test("pageTitle does not escape the site", () => {
  assert.equal(pageTitle({ site: "a&b", rangeId: "today" }), "a&b \u00b7 Today");
});

test("say.css hides the help button on touch devices and keeps the theme toggle", () => {
  const css = readStyle("say");
  const rules = cssRules(css);
  const on = (sel, media = null) => rules.find((r) => r.media === media && r.selectors.includes(sel));
  assert.equal(on(".dash .keys-btn--help", "(hover: none) and (pointer: coarse)")?.decls.display, "none");
  assert.ok(rules.filter((r) => r.selectors.includes(".dash .keys-btn")).every((r) => r.decls.display !== "none"));
  assert.equal(on(".dash .keys-switch")?.decls["border-top"], "1px solid var(--dash-rule)");
  assert.ok(!hasRawColor(css));
  const tokens = tokenNames();
  for (const name of usedVars(css)) assert.ok(tokens.has(name), name);
});

test("custom range chip for one day and for several days", () => {
  const say = (from, to) =>
    sayHtml({ site: "a", metric: "views", value: 5, rangeId: "custom", bucket: null, from, to });
  assert.equal(text(say(DAY(2026, 3, 3), DAY(2026, 3, 3))), "a had 5 page views on Mar 3, 2026.");
  assert.equal(text(say(DAY(2026, 3, 1), DAY(2026, 3, 9))), "a had 5 page views from Mar 1, 2026 to Mar 9, 2026.");
  assert.match(String(say(DAY(2026, 3, 1), DAY(2026, 3, 9))), /data-pick="range"/);
});

test("hour bucket in utc and in the local zone", () => {
  const h = (d, hh) => DAY(...d) * 24 + hh;
  const say = (hour, zone) =>
    text(
      sayHtml({
        site: "a",
        metric: "views",
        value: 5,
        rangeId: "today",
        zone,
        timeZone: "America/New_York",
        bucket: { hour },
      }),
    );
  assert.equal(say(h([2026, 3, 3], 9)), "a had 5 page views from 09:00 to 10:00 UTC.");
  assert.equal(say(h([2026, 3, 3], 9), "utc"), "a had 5 page views from 09:00 to 10:00 UTC.");
  assert.equal(
    say(h([2026, 3, 3], 15), "local"),
    "a had 5 page views from 10:00 to 11:00 on Tue, Mar 3 (America/New_York).",
  );
  assert.equal(
    say(h([2026, 3, 3], 2), "local"),
    "a had 5 page views from 21:00 to 22:00 on Mon, Mar 2 (America/New_York).",
  );
});

test("month text for a custom month bucket", () => {
  const b = { start: DAY(2026, 3, 1) };
  assert.equal(
    text(sayHtml({ site: "a", metric: "views", value: 5, rangeId: "custom", kind: "month", bucket: b })),
    "a had 5 page views in March.",
  );
  assert.match(
    text(sayHtml({ site: "a", metric: "views", value: 5, rangeId: "custom", kind: "day", bucket: b })),
    /on Sunday, Mar 1\.$/,
  );
});

test("note range chip reads the days in UTC", () => {
  const out = sayHtml({
    site: "landing",
    metric: "visitors",
    value: 120,
    rangeId: "note",
    bucket: null,
    days: { from: DAY(2026, 2, 25), to: DAY(2026, 3, 11) },
  });
  assert.equal(text(out), "landing had 120 visitors from Feb 25 to Mar 11.");
  assert.match(String(out), /data-pick="range"/);
});
