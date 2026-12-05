import test from "node:test";
import assert from "node:assert/strict";
import { changeHtml } from "./changes.js";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.js";

const row = (key, visitors, views = visitors, sessions = visitors) => ({ key, visitors, views, sessions });
const mk = (visitors, extra = {}) => ({
  total: { visitors, views: visitors * 2, sessions: visitors, bounces: 0 },
  paths: [],
  referrers: [],
  utmSources: [],
  devices: [],
  browsers: [],
  oses: [],
  timeZones: [],
  ...extra,
});
const text = (h) => h.replace(/<[^>]+>/g, "");
const run = (stats, previous, metric = "visitors", rangeId = "7d") =>
  String(changeHtml({ stats, previous, metric, rangeId }));

test("example sentence", () => {
  const stats = mk(138, { referrers: [row("x.com", 250)], paths: [row("/blog/launch", 90), row("/", 40)] });
  const prev = mk(100, { referrers: [row("x.com", 40)], paths: [row("/blog/launch", 60), row("/", 40)] });
  assert.equal(
    run(stats, prev),
    'Visitors are up 38%. Most of it comes from <span class="say-change-key">x.com</span> (<span class="say-change-num">+210 visitors</span>) and <span class="say-change-key">/blog/launch</span>.',
  );
});

test("down case uses the minus sign", () => {
  const out = text(run(mk(50, { paths: [row("/a", 10)] }), mk(100, { paths: [row("/a", 60)] })));
  assert.equal(out, "Visitors are down 50%. Most of it comes from /a (−50 visitors).");
});

test("about the same", () => {
  const previous = mk(1003, { paths: [row("/a", 3)] });
  assert.equal(run(mk(1000), previous), "Visitors are about the same as in the previous period.");
});

test("empty cases", () => {
  assert.equal(run(mk(5), mk(3), "visitors", "realtime"), "");
  assert.equal(run(mk(5), null), "");
  assert.equal(run(null, mk(3)), "");
  assert.equal(run(mk(5), mk(0)), "");
});

test("ratio metrics fall back to visitors; views and sessions units", () => {
  assert.match(run(mk(150), mk(100), "bounce-rate"), /^Visitors are up 50%/);
  assert.match(run(mk(150), mk(100), "nope"), /^Visitors are up 50%/);
  assert.match(run(mk(150), mk(100), "views"), /^Page views are up 50%/);
  assert.match(run(mk(150), mk(100), "sessions"), /^Sessions are up 50%/);
});

test("one contributor and none", () => {
  assert.equal(
    text(run(mk(150, { referrers: [row("x.com", 50)] }), mk(100))),
    "Visitors are up 50%. Most of it comes from x.com (+50 visitors).",
  );
  assert.equal(text(run(mk(150), mk(100))), "Visitors are up 50%.");
  assert.equal(
    text(run(mk(150, { paths: [row("/a", 1)] }), mk(100, { paths: [row("/a", 9)] }))),
    "Visitors are up 50%.",
  );
});

test("labels: Direct, no-campaign skipped, devices, country", () => {
  const stats = mk(200, {
    referrers: [row("", 80)],
    utmSources: [row("(none)", 99)],
    timeZones: [row("Europe/Paris", 70)],
  });
  const out = text(run(stats, mk(100)));
  assert.match(out, /Direct \(\+80 visitors\) and France\./);
  assert.doesNotMatch(out, /none/);
  assert.match(text(run(mk(200, { devices: [row("mobile", 60)] }), mk(100))), /Mobile \(\+60 visitors\)/);
  assert.match(
    text(run(mk(200, { devices: [row("constructor", 60)] }), mk(100))),
    /from constructor \(\+60 visitors\)/,
  );
});

test("rows only in one period", () => {
  const out = text(run(mk(100, { paths: [row("/new", 30)] }), mk(50, { paths: [row("/gone", 5)] })));
  assert.match(out, /\/new \(\+30 visitors\)/);
  const down = text(run(mk(50, { paths: [row("/new", 5)] }), mk(100, { paths: [row("/gone", 30)] })));
  assert.match(down, /\/gone \(−30 visitors\)/);
});

test("tie order: dimension order, then list order", () => {
  const stats = mk(200, {
    paths: [row("/p", 10)],
    browsers: [row("Firefox", 10)],
    referrers: [row("a.com", 10), row("b.com", 10)],
  });
  assert.match(text(run(stats, mk(100))), /from a\.com \(\+10 visitors\) and \/p\./);

  const previous = mk(200, { paths: [row("/gone-first", 10), row("/gone-second", 10), row("/still-here", 20)] });
  const current = mk(100, { paths: [row("/still-here", 10)] });
  assert.match(text(run(current, previous)), /from \/still-here \(−10 visitors\)/);
  assert.match(text(run(mk(100, { paths: [row("/still-here", 20)] }), previous)), /from \/gone-first \(−10 visitors\)/);
});

test("escaping", () => {
  const out = run(mk(150, { referrers: [row("<img src=x>", 50)] }), mk(100));
  assert.match(out, /&lt;img src=x&gt;/);
  assert.doesNotMatch(out, /<img/);
});

test("singular unit and grouping", () => {
  assert.match(text(run(mk(101, { paths: [row("/a", 1)] }), mk(100))), /\(\+1 visitor\)/);
  assert.match(run(mk(12600), mk(1000)), /up 1,160%/);
});

test("returns Html, also when empty", () => {
  assert.ok(isHtml(changeHtml({ stats: mk(150), previous: mk(100), metric: "visitors", rangeId: "7d" })));
  assert.ok(isHtml(changeHtml({ stats: mk(5), previous: null, metric: "visitors", rangeId: "7d" })));
});

test("a script-like referrer is escaped", () => {
  const out = run(mk(150, { referrers: [row("<img src=x onerror=alert(1)>", 50)] }), mk(100));
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
});
