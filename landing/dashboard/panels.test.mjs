import test from "node:test";
import assert from "node:assert/strict";
import { renderReport, renderLoading, renderEmpty, renderError } from "./panels.js";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";

const row = (key, views) => ({ key, views, sessions: views, visitors: 1 });
const many = Array.from({ length: 15 }, (_, i) => row(`/p${i}`, 100 - i));
const stats = {
  site: "s", from: 20000, to: 20006,
  total: { views: 12345, sessions: 2345, visitors: 345 },
  days: [{ day: 20000, views: 5, sessions: 3, visitors: 2 }],
  paths: [row("<img src=x>", 9), ...many],
  referrers: [row("", 4), row("example.com", 2)],
  utmSources: [],
  devices: [row("desktop", 3)],
  browsers: [],
  oses: [],
  languages: [],
  timeZones: [row("Europe/Paris", 3), row("", 1)],
  events: [{ name: "signup", count: 7 }],
};

test("totals are formatted and chart present", () => {
  const html = renderReport(stats, "7d");
  assert.match(html, /12,345/);
  assert.match(html, /<svg class="chart"/);
  assert.equal(html.split("Sum of the daily visitors, so one visitor on three days counts three times.").length, 2);
  assert.match(html, /Direct/);
});

test("totals sit in the Over time card above the chart", () => {
  const html = renderReport(stats, "7d");
  const card = html.split("<h2 class=\"card__title\">Over time</h2>")[1].split("</section>")[0];
  const tiles = card.indexOf("dashboard__tiles");
  assert.ok(tiles >= 0 && tiles < card.indexOf('<svg class="chart"'));
  assert.equal(html.match(/class="dashboard__tile-value"/g).length, 3);
  for (const l of ["Page views", "Sessions", "Visitors"]) assert.ok(card.indexOf(l) < card.indexOf('<svg class="chart"'));
});

test("section headings appear", () => {
  const html = renderReport(stats, "7d");
  for (const h of ["Over time", "Top pages", "Sources", "UTM sources", "Devices", "Custom events", "Countries (approximate)"])
    assert.ok(html.includes(h), h);
  assert.match(html, /Countries \(approximate\)/);
});

test("at most 10 rows per table", () => {
  const html = renderReport({ ...stats, paths: many }, "7d");
  const pages = html.split("<caption>Paths</caption>")[1].split("</table>")[0];
  assert.equal(pages.match(/<tr>/g).length, 11); // header + 10
});

test("empty tables show the empty text", () => {
  const html = renderReport(stats, "7d");
  assert.ok(html.includes("No data for this period."));
  const none = renderReport({ ...stats, events: [], paths: [] }, "7d");
  assert.ok(none.split("No data for this period.").length > 3);
});

test("canister strings are escaped", () => {
  const html = renderReport(stats, "7d");
  assert.ok(!html.includes("<img src=x>"));
  assert.ok(html.includes("&lt;img src=x&gt;"));
});

test("loading, empty and error states", () => {
  assert.match(renderLoading(), /aria-busy="true"/);
  assert.match(renderLoading(), /Loading…/);
  assert.equal(renderEmpty("<b>x</b>").includes("<b>"), false);
  const err = renderError("<script>bad</script>");
  assert.ok(!err.includes("<script>"));
  assert.match(err, /role="alert"/);
  assert.ok(err.includes('<button type="button" class="button" data-action="retry">Retry</button>'));
});

test("dashboard.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("dashboard");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
  for (const c of ["views", "sessions", "visitors"]) assert.match(css, new RegExp(`chart__line--${c}`));
});

test("series tokens exist in both themes", () => {
  const tokens = readStyle("tokens");
  const i = tokens.indexOf("@media (prefers-color-scheme: dark)");
  for (const part of [tokens.slice(0, i), tokens.slice(i)])
    for (const n of [1, 2, 3]) assert.match(part, new RegExp(`--color-series-${n}:\\s*#[0-9a-f]{6};`, "i"));
});
