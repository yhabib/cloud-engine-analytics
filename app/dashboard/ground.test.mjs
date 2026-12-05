import { test } from "node:test";
import assert from "node:assert/strict";
import { renderGround as renderGroundHtml } from "./ground.js";
const renderGround = (...args) => String(renderGroundHtml(...args));
import { escape } from "@cloud-engine-analytics/shared/ui/html.ts";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";

const r = (key, visitors) => ({ key, views: visitors * 2, sessions: visitors, visitors });
const many = (n, prefix = "k") => Array.from({ length: n }, (_, i) => r(`${prefix}${i}`, i + 1));
function stats(over = {}) {
  return {
    total: { views: 200, sessions: 100, visitors: 100 },
    paths: [r("/a", 50), r("/b", 25)],
    referrers: [r("", 40), r("(none)", 10), r("x.com", 20)],
    utmSources: [r("news", 10)],
    devices: [r("1280x720", 5)],
    browsers: [r("Firefox", 5)],
    oses: [r("Linux", 5)],
    timeZones: [r("Europe/Berlin", 30), r("Nowhere/Land", 3)],
    events: [],
    ...over,
  };
}
const section = (html, name) =>
  html.match(new RegExp(`<section class="ledger-section ledger-section--${name}">[\\s\\S]*?</section>`))[0];
const panel = (html, id) => html.match(new RegExp(`<div role="tabpanel" id="ledger-panel-${id}"[\\s\\S]*?</div>`))[0];
const topPages = (html) => panel(section(html, "pages"), "top-pages");
const rowCount = (html) => (html.match(/class="ledger-row"/g) || []).length;

const sourceTabs = [
  ["utm-sources", "Source", "utmSources", "No source"],
  ["utm-mediums", "Medium", "utmMediums", "No medium"],
  ["utm-campaigns", "Campaign", "utmCampaigns", "No campaign"],
  ["refs", "Ref", "refs", "No ref"],
];

test("sections and their order", () => {
  const html = renderGround(stats());
  const heads = [...html.matchAll(/<h2 class="ledger-title">([^<]*)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(heads, ["Pages", "Sources", "Countries", "Devices", "Events"]);
  assert.match(section(html, "pages"), /Top pages/);
  assert.doesNotMatch(section(html, "pages"), /by visitors/);
});

test("row limits", () => {
  const html = renderGround(stats({ paths: many(15), browsers: many(9), referrers: many(14, "h") }));
  assert.equal(rowCount(topPages(html)), 10);
  assert.equal(rowCount(panel(section(html, "devices"), "browsers")), 5);
  assert.equal(rowCount(panel(section(html, "sources"), "referrers")), 10);
});

test("sort, share and bar width", () => {
  const html = topPages(
    renderGround(
      stats({ paths: [r("/s", 1), r("/big", 1234), r("/m", 617)], total: { views: 1, sessions: 1, visitors: 3000 } }),
    ),
  );
  assert.ok(html.indexOf(">/big<") < html.indexOf(">/m<") && html.indexOf(">/m<") < html.indexOf(">/s<"));
  assert.match(html, /1,234/);
  assert.match(html, /67%/);
  assert.match(html, /width:100%/);
  assert.match(html, /width:50%/);
  assert.match(html, /width:1%/);
  assert.match(html, /tabular|ledger-value/);
});

test("share is 0% when the list sums to 0", () => {
  const html = renderGround(stats({ paths: [r("/a", 0), r("/b", 0)] }));
  assert.match(topPages(html), />0%</);
  assert.doesNotMatch(topPages(html), /NaN/);
});

test("share is value over the sum of the list", () => {
  const html = topPages(
    renderGround(stats({ paths: [r("/a", 50), r("/b", 25), r("/c", 25)], total: { visitors: 1000 } })),
  );
  assert.deepEqual(
    [...html.matchAll(/ledger-share">(\d+)%/g)].map((m) => m[1]),
    ["50", "25", "25"],
  );
});

test("share uses all rows, including those cut by the limit", () => {
  const rows = [r("/a", 10), ...Array.from({ length: 11 }, (_, i) => r(`/p${i}`, 10))];
  const html = topPages(renderGround(stats({ paths: rows })));
  assert.equal(rowCount(html), 10);
  assert.match(html, /ledger-share">8%/);
});

test("(none) is Direct with a source icon", () => {
  const html = renderGround(stats({ referrers: [r("(none)", 5)] }));
  const refs = panel(section(html, "sources"), "referrers");
  assert.match(refs, /aria-hidden="true"[^>]*data-icon="link"[\s\S]*?<\/svg><span>Direct<\/span>/);
  assert.doesNotMatch(refs, /\(none\)/);
});

test("devices are named and escaped", () => {
  const html = renderGround(
    stats({ devices: [r("desktop", 1), r("mobile", 1), r("tablet", 1), r("unknown", 1), r("<b>", 1)] }),
  );
  const scr = panel(section(html, "devices"), "screens");
  for (const n of ["Desktop", "Mobile", "Tablet", "Unknown"]) assert.match(scr, new RegExp(`<span>${n}</span>`));
  assert.match(scr, /<span>&lt;b&gt;<\/span>/);
});

test("rows carry icons", () => {
  const html = renderGround(
    stats({ referrers: [r("", 5), r("x.com", 4), r("odd.example", 3)], devices: [r("desktop", 1), r("", 1)] }),
  );
  const icons = (h) =>
    [...h.matchAll(/<svg class="ledger-icon"(?=[^>]*aria-hidden="true")[^>]*data-icon="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(icons(panel(section(html, "sources"), "referrers")), ["link", "x", "globe"]);
  assert.deepEqual(icons(panel(section(html, "devices"), "browsers")), ["firefox"]);
  assert.deepEqual(icons(panel(section(html, "devices"), "systems")), ["linux"]);
  assert.deepEqual(icons(panel(section(html, "devices"), "screens")), ["desktop", "screen-unknown"]);
  assert.doesNotMatch(html, /ledger-tile/);
});

test("countries tabs and panels", () => {
  const html = section(renderGround(stats()), "countries");
  assert.match(html, /data-tabs role="tablist" aria-label="Countries"/);
  assert.equal((html.match(/role="tab"/g) || []).length, 2);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 2);
  assert.match(html, /id="ledger-tab-map" aria-selected="true" aria-controls="ledger-panel-map"/);
  assert.match(
    html,
    /id="ledger-tab-countries" aria-selected="false" tabindex="-1" aria-controls="ledger-panel-countries"/,
  );
  assert.doesNotMatch(html, /id="ledger-panel-map"[^>]* hidden/);
  assert.match(html, /id="ledger-panel-countries"[^>]* hidden>/);
});

test("countries map panel", () => {
  const html = section(renderGround(stats()), "countries");
  const map = html.slice(html.indexOf('id="ledger-panel-map"'), html.indexOf('id="ledger-panel-countries"'));
  assert.match(map, /class="map-svg"/);
  assert.match(map, /<path class="map-country map-country--on"[^>]*data-code="DE"/);
  assert.doesNotMatch(map, /No data for this period/);
});

test("countries list panel and note", () => {
  const html = section(renderGround(stats()), "countries");
  const list = html.slice(html.indexOf('id="ledger-panel-countries"'));
  assert.match(list, /<i class="ledger-flag" aria-hidden="true">\u{1F1E9}\u{1F1EA}<\/i><span>Germany<\/span>/u);
  assert.match(list, /<span>Unknown<\/span>/);
  assert.equal((html.match(/ledger-flag/g) || []).length, 1);
  assert.doesNotMatch(html, /ledger-code/);
  assert.equal((html.match(/Approximate, from the time zone\./g) || []).length, 1);
  assert.ok(html.indexOf("Approximate") > html.lastIndexOf('role="tabpanel"'));
});

test("countries map with no data", () => {
  const html = section(renderGround(stats({ timeZones: [] })), "countries");
  assert.match(html, /class="map-svg"/);
  assert.doesNotMatch(html, /map-country--on/);
  assert.match(html, /No data for this period\./);
  assert.doesNotMatch(html, /Approximate/);
});

test("path rows use the mono class, others do not", () => {
  const html = renderGround(stats());
  assert.match(topPages(html), /ledger-key ledger-path/);
  assert.doesNotMatch(section(html, "devices"), /ledger-path/);
});

test("tabs markup", () => {
  const html = section(renderGround(stats()), "sources");
  assert.match(html, /data-tabs role="tablist" aria-label="Sources"/);
  const tabs = [["referrers", "Referrers"], ...sourceTabs];
  assert.deepEqual(
    [...html.matchAll(/role="tab" id="ledger-tab-([^"]+)"/g)].map((m) => m[1]),
    tabs.map(([id]) => id),
  );
  assert.deepEqual(
    [...html.matchAll(/role="tabpanel" id="ledger-panel-([^"]+)"/g)].map((m) => m[1]),
    tabs.map(([id]) => id),
  );
  for (const [id, title] of tabs) {
    const selected = id === "referrers";
    const tabState = selected ? 'aria-selected="true"' : 'aria-selected="false" tabindex="-1"';
    assert.ok(html.includes(`id="ledger-tab-${id}" ${tabState} aria-controls="ledger-panel-${id}">${title}</button>`));
    assert.ok(
      panel(html, id).startsWith(
        `<div role="tabpanel" id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"${selected ? "" : " hidden"}>`,
      ),
    );
  }
});

for (const [id, title, field, none] of sourceTabs) {
  test(`${title} sorts by visitors and shows only the first ten rows`, () => {
    const rows = many(12, id).map((row) => ({ ...row, views: 100 - row.visitors, sessions: 100 - row.visitors }));
    const html = panel(section(renderGround(stats({ [field]: rows })), "sources"), id);
    const keys = [...html.matchAll(/class="ledger-key"><span>([^<]*)<\/span>/g)].map((m) => m[1]);
    assert.deepEqual(
      keys,
      rows
        .slice(2)
        .reverse()
        .map((row) => row.key),
    );
    assert.equal(rowCount(html), 10);
  });

  test(`${title} labels absent values and escapes keys`, () => {
    const html = panel(section(renderGround(stats({ [field]: [r("(none)", 5), r("<b>", 3)] })), "sources"), id);
    assert.ok(html.includes(`<span>${none}</span>`));
    assert.match(html, /<span>&lt;b&gt;<\/span>/);
    assert.doesNotMatch(html, /\(none\)|<b>|ledger-icon/);
  });
}

test("older stats still render the Sources panel", () => {
  const html = section(renderGround(stats()), "sources");
  assert.match(panel(html, "referrers"), /Direct/);
  assert.match(panel(html, "utm-sources"), /news/);
  for (const id of ["utm-mediums", "utm-campaigns", "refs"]) {
    assert.match(panel(html, id), /No data for this period\./);
  }
});

test("non-array Sources lists render as empty", () => {
  const html = section(
    renderGround(stats({ referrers: null, utmSources: "news", utmMediums: {}, utmCampaigns: 1, refs: false })),
    "sources",
  );
  for (const id of ["referrers", ...sourceTabs.map(([id]) => id)]) {
    assert.match(panel(html, id), /No data for this period\./);
  }
});

test("devices tabs markup", () => {
  const html = section(renderGround(stats()), "devices");
  assert.match(html, /data-tabs role="tablist" aria-label="Devices"/);
  assert.equal((html.match(/role="tab"/g) || []).length, 3);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 3);
  assert.match(html, /id="ledger-tab-browsers" aria-selected="true" aria-controls="ledger-panel-browsers"/);
  assert.match(
    html,
    /id="ledger-tab-systems" aria-selected="false" tabindex="-1" aria-controls="ledger-panel-systems"/,
  );
  assert.match(
    html,
    /id="ledger-tab-screens" aria-selected="false" tabindex="-1" aria-controls="ledger-panel-screens"/,
  );
  assert.doesNotMatch(html, /id="ledger-panel-browsers"[^>]* hidden/);
  assert.match(html, /id="ledger-panel-systems"[^>]* hidden>/);
  assert.match(html, /id="ledger-panel-screens"[^>]* hidden>/);
});

test("empty lists", () => {
  const html = renderGround(
    stats({
      paths: [],
      referrers: [],
      utmSources: [],
      utmMediums: [],
      utmCampaigns: [],
      refs: [],
      devices: [],
      browsers: [],
      oses: [],
      timeZones: [],
    }),
  );
  for (const n of ["pages", "countries"]) {
    assert.match(section(html, n), /<h2 class="ledger-title">/);
    assert.match(section(html, n), /No data for this period\./);
  }
  assert.equal((section(html, "devices").match(/No data for this period\./g) || []).length, 3);
  assert.equal((section(html, "sources").match(/No data for this period\./g) || []).length, 5);
  assert.doesNotMatch(section(html, "countries"), /Approximate/);
});

const evHtml = (events, total = { views: 200, sessions: 100, visitors: 100 }) => {
  const html = renderGround(stats({ events, total }));
  return html.slice(html.indexOf('<section class="ledger-events">'));
};
const shareOf = (html) => [...html.matchAll(/<span class="ledger-share"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);

test("events show the rate against visitors", () => {
  const ev = evHtml([{ name: "signup", count: 8, visitors: 25 }]);
  assert.deepEqual(shareOf(ev), ["25%"]);
  assert.match(ev, /title="25% of visitors"/);
  assert.match(ev, /aria-label="25% of visitors"/);
  assert.match(ev, /<span class="ledger-value">8 times<\/span>/);
  assert.match(ev, /ledger-of">percent of visitors who sent the event</);
});

test("event rate is absent without visitors or a denominator", () => {
  const none = evHtml([
    { name: "a", count: 3, visitors: 0 },
    { name: "b", count: 2 },
  ]);
  assert.deepEqual(shareOf(none), []);
  const zero = evHtml([{ name: "a", count: 3, visitors: 5 }], { views: 0, sessions: 0, visitors: 0 });
  assert.deepEqual(shareOf(zero), []);
  for (const h of [none, zero]) assert.doesNotMatch(h, /NaN|Infinity|of visitors"/);
});

test("event rate rounds and is not clamped", () => {
  assert.deepEqual(shareOf(evHtml([{ name: "a", count: 1, visitors: 1 }], { visitors: 3 })), ["33%"]);
  assert.deepEqual(shareOf(evHtml([{ name: "a", count: 1, visitors: 150 }])), ["150%"]);
});

test("events keep the count order and escape names", () => {
  const ev = evHtml([
    { name: "x<b>", count: 1, visitors: 1 },
    { name: "big", count: 9, visitors: 2 },
    { name: "tie", count: 1, visitors: 3 },
  ]);
  assert.ok(ev.indexOf("big") < ev.indexOf("x&lt;b&gt;"));
  assert.ok(ev.indexOf("x&lt;b&gt;") < ev.indexOf(">tie<"));
  assert.doesNotMatch(ev, /x<b>/);
});

test("events, empty and filled", () => {
  const none = renderGround(stats());
  assert.match(none, /ledger-events--empty/);
  assert.match(none, /No custom events in this period\. Send the first one with <code>cea\.track\("signup"\)<\/code>/);
  const some = renderGround(
    stats({
      events: [
        { name: "a", count: 2 },
        { name: "signup", count: 8 },
      ],
    }),
  );
  const ev = some.slice(some.indexOf('<section class="ledger-events">'));
  assert.ok(ev.indexOf("signup") < ev.indexOf(">a<"));
  assert.match(ev, /width:100%/);
  assert.match(ev, /width:25%/);
  assert.doesNotMatch(ev, /ledger-share/);
  assert.match(ev, /<span class="ledger-value">8 times<\/span>/);
  assert.match(ev, /<span class="ledger-value">2 times<\/span>/);
  const units = renderGround(
    stats({
      events: [
        { name: "one", count: 1 },
        { name: "big", count: 1234 },
        { name: "zero", count: 0 },
      ],
    }),
  );
  assert.match(units, /<span class="ledger-value">1 time<\/span>/);
  assert.match(units, /<span class="ledger-value">1,234 times<\/span>/);
  assert.match(units, /<span class="ledger-value">0 times<\/span>/);
  const pages = renderGround(stats({ paths: [r("/p", 5)] }));
  const pagesHtml = pages.slice(0, pages.indexOf('<section class="ledger-events'));
  assert.match(pagesHtml, /<span class="ledger-value">5<\/span>/);
});

test("escapes canister strings", () => {
  const bad = '<img src=x onerror="1">';
  const html = renderGround(
    stats({
      paths: [r(bad, 1)],
      referrers: [r(bad, 1)],
      utmSources: [r(bad, 1)],
      browsers: [r(bad, 1)],
      oses: [r(bad, 1)],
      devices: [r(bad, 1)],
      events: [{ name: bad, count: 1 }],
    }),
  );
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test("the only emoji are flags inside ledger-flag", () => {
  const html = renderGround(stats({ events: [{ name: "x", count: 1 }] }));
  const flags = [...html.matchAll(/<i class="ledger-flag" aria-hidden="true">([^<]*)<\/i>/g)].map((m) => m[1]);
  assert.ok(flags.length > 0);
  const rest = html.replace(/<i class="ledger-flag"[^>]*>[^<]*<\/i>/g, "");
  assert.doesNotMatch(rest, /\p{Extended_Pictographic}|\p{Regional_Indicator}/u);
});

test("ledger.css uses declared tokens, no raw colour, has the 900px query", () => {
  const css = readStyle("ledger");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(css);
  const strip = rules.find((r) => r.media === "(max-width: 900px)" && r.selectors.includes(".dash .ledger-strip"));
  assert.equal(strip?.decls["grid-template-columns"], "1fr");
  for (const { selectors } of rules) for (const s of selectors) assert.match(s, /^\.dash /);
});

const shareList = (html) => [...html.matchAll(/ledger-share">(\d+)%/g)].map((m) => Number(m[1]));

test("six equal rows share exactly 100", () => {
  const rows = Array.from({ length: 6 }, (_, i) => r(`/p${i}`, 10));
  const sh = shareList(topPages(renderGround(stats({ paths: rows }))));
  assert.equal(sh.length, 6);
  assert.equal(
    sh.reduce((a, b) => a + b, 0),
    100,
  );
});

test("three equal rows give 34, 33, 33", () => {
  const rows = [r("/a", 5), r("/b", 5), r("/c", 5)];
  assert.deepEqual(shareList(topPages(renderGround(stats({ paths: rows })))), [34, 33, 33]);
});

test("shown shares sum to at most 100 when rows are cut", () => {
  const rows = Array.from({ length: 23 }, (_, i) => r(`/p${i}`, 7));
  const sh = shareList(topPages(renderGround(stats({ paths: rows }))));
  assert.equal(sh.length, 10);
  assert.ok(sh.reduce((a, b) => a + b, 0) <= 100);
});

test("ledger.css uses --dash-bar and --dash-head in the right rules", () => {
  const rules = cssRules(readStyle("ledger"));
  const decl = (sel, prop) => rules.find((r) => r.selectors.includes(sel) && r.decls[prop])?.decls[prop];
  assert.match(decl(".dash .ledger-bar", "background"), /var\(--dash-bar\)/);
  assert.match(decl(".dash .ledger-head", "border-bottom"), /var\(--dash-head\)/);
  assert.match(decl(".dash .ledger-events--empty", "border-top"), /var\(--dash-head\)/);
});

test("ledger.css gives .dash .ledger-tab a box at least 24px high", () => {
  const rule = cssRules(readStyle("ledger")).find(
    (r) => r.selectors.includes(".dash .ledger-tab") && r.decls["min-height"],
  );
  assert.ok(rule);
  assert.ok(parseFloat(rule.decls["min-height"]) >= 24);
  assert.match(rule.decls["min-height"], /px$/);
  assert.equal(rule.decls["box-sizing"], "border-box");
});

test("a note is printed before the lists and escaped", () => {
  const html = renderGround(stats(), { note: "All <of> today" });
  assert.ok(html.includes('<p class="ledger-note ledger-range-note">All &lt;of&gt; today</p>'));
  assert.ok(html.indexOf("ledger-range-note") < html.indexOf("ledger-cols"));
  assert.ok(html.indexOf("ledger-range-note") < html.indexOf("ledger-events"));
  assert.ok(!renderGround(stats()).includes("ledger-range-note"));
  assert.equal(renderGround(stats(), {}), renderGround(stats()));
});

test("ledger.css has a .dash .ledger-range-note rule", () => {
  const rule = cssRules(readStyle("ledger")).find((r) => r.selectors.includes(".dash .ledger-range-note"));
  assert.equal(rule?.decls.margin, "0 0 24px");
});

test("no rejected note when rejected is 0, missing or not a number", () => {
  const cases = [{}, { rejected: 0 }, { rejected: -3 }, { rejected: "bad" }, { rejected: NaN }, { rejected: Infinity }];
  for (const over of cases) {
    assert.ok(!renderGround(stats(over)).includes("ledger-rejected-note"));
  }
});

test("rejected note uses singular for 1", () => {
  const html = renderGround(stats({ rejected: 1 }));
  assert.ok(
    html.includes(
      '<p class="ledger-note ledger-rejected-note">1 beacon was turned away by the rate limit on these days.</p>',
    ),
  );
});

test("rejected note formats thousands separator for plural counts", () => {
  const html = renderGround(stats({ rejected: 1234 }));
  assert.ok(
    html.includes(
      '<p class="ledger-note ledger-rejected-note">1,234 beacons were turned away by the rate limit on these days.</p>',
    ),
  );
});

test("rejected note sits after events when a range note is also given", () => {
  const html = renderGround(stats({ rejected: 5 }), { note: "All of today" });
  assert.ok(html.indexOf("ledger-rejected-note") > html.indexOf("ledger-events"));
  assert.ok(html.indexOf("ledger-range-note") < html.indexOf("ledger-cols"));
});

const pg = (key, sessions, bounces, exits = 0, views = sessions) => ({ key, views, sessions, exits, bounces });
const exitPanel = (html) => panel(section(html, "pages"), "exit-pages");
const bouncePanel = (html) => panel(section(html, "pages"), "bounce-pages");
const keysOf = (html) => [...html.matchAll(/ledger-path"><span>([^<]*)<\/span>/g)].map((m) => m[1]);

test("pages tabs: ids, roles, selection", () => {
  const html = section(renderGround(stats()), "pages");
  assert.match(html, /data-tabs role="tablist" aria-label="Pages"/);
  assert.equal((html.match(/role="tab"/g) || []).length, 3);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 3);
  for (const id of ["top-pages", "exit-pages", "bounce-pages"]) {
    assert.match(html, new RegExp(`id="ledger-tab-${id}"`));
    assert.match(html, new RegExp(`id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"`));
    assert.match(html, new RegExp(`aria-controls="ledger-panel-${id}"`));
  }
  assert.match(html, /id="ledger-tab-top-pages" aria-selected="true"/);
  assert.match(html, /id="ledger-tab-exit-pages" aria-selected="false"/);
  assert.match(html, /id="ledger-panel-exit-pages"[^>]* hidden/);
  assert.match(html, /id="ledger-panel-bounce-pages"[^>]* hidden/);
  assert.doesNotMatch(html, /id="ledger-panel-top-pages"[^>]* hidden/);
});

test("exit pages: order, ties, limit, shares", () => {
  const exitPages = [pg("/a", 1, 0, 2), pg("/b", 1, 0, 6), pg("/c", 1, 0, 2)];
  const html = exitPanel(renderGround(stats({ exitPages })));
  assert.deepEqual(keysOf(html), ["/b", "/a", "/c"]);
  assert.deepEqual(
    [...html.matchAll(/ledger-share">(\d+)%/g)].map((m) => m[1]),
    ["60", "20", "20"],
  );
  const many15 = Array.from({ length: 15 }, (_, i) => pg(`/p${i}`, 1, 0, i + 1));
  assert.equal(rowCount(exitPanel(renderGround(stats({ exitPages: many15 })))), 10);
});

test("bounce rate: rounded percent, order, limit, bar", () => {
  const pages = [pg("/a", 3, 1), pg("/b", 10, 10), pg("/z", 0, 0), pg("/c", 3, 2)];
  const html = bouncePanel(renderGround(stats({ pages })));
  assert.deepEqual(keysOf(html), ["/b", "/a", "/c"]);
  assert.deepEqual(
    [...html.matchAll(/ledger-value">([^<]*)</g)].map((m) => m[1]),
    ["100%", "33%", "67%"],
  );
  assert.match(html, /width:100%/);
  assert.match(html, /width:33%/);
  assert.doesNotMatch(html, /ledger-share/);
  assert.doesNotMatch(html, />\/z</);
  const many15 = Array.from({ length: 15 }, (_, i) => pg(`/p${i}`, i + 1, 1));
  assert.equal(rowCount(bouncePanel(renderGround(stats({ pages: many15 })))), 10);
});

test("missing or non-array page lists give the empty text", () => {
  for (const bad of [{}, { pages: null, exitPages: "x" }, { pages: [pg("/z", 0, 0)], exitPages: [] }]) {
    const html = renderGround(stats(bad));
    assert.match(exitPanel(html), /No data for this period\./);
    assert.match(bouncePanel(html), /No data for this period\./);
  }
  assert.match(topPages(renderGround(stats({ paths: [] }))), /No data for this period\./);
});

test("page keys are escaped in the new panels", () => {
  const key = '/<img src=x>&"';
  const html = renderGround(stats({ pages: [pg(key, 2, 1)], exitPages: [pg(key, 2, 1, 1)] }));
  for (const p of [exitPanel(html), bouncePanel(html)]) {
    assert.doesNotMatch(p, /<img/);
    assert.match(p, /&lt;img src=x&gt;/);
  }
});

test("a hostile beacon key never appears unescaped in any list", () => {
  const bad = "<img src=x onerror=alert(1)>";
  const cases = {
    paths: { paths: [r(bad, 3)] },
    referrers: { referrers: [r(bad, 3)] },
    utmSources: { utmSources: [r(bad, 3)] },
    browsers: { browsers: [r(bad, 3)] },
    oses: { oses: [r(bad, 3)] },
    devices: { devices: [r(bad, 3)] },
    event: { events: [{ name: bad, count: 2, visitors: 1 }] },
  };
  for (const [name, over] of Object.entries(cases)) {
    const out = renderGround(stats(over));
    assert.ok(!out.includes(bad), name);
    assert.ok(out.includes(escape(bad)), name);
  }
});
