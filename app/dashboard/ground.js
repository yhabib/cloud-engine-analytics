// The lower part of the dashboard: lists without cards. Pure functions that return strings.
import { escape } from "./chart.js";
import { countries, flagOf } from "./countries.js";
import { renderMap } from "./map.js";
import { browserIcon, systemIcon, screenIcon, sourceIcon } from "./icons.js";

const EMPTY_TEXT = "No data for this period.";
const COUNTRIES_NOTE = "Approximate, from the time zone.";
const FIRST_ROWS = 10;
const SECOND_ROWS = 5;

const grouped = (v) => (Number(v) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
const visitorsOf = (r) => Number(r.visitors) || 0;
const sorted = (rows) =>
  (Array.isArray(rows) ? rows : []).map((r, i) => [r, i]).sort((a, b) => visitorsOf(b[0]) - visitorsOf(a[0]) || a[1] - b[1]).map((p) => p[0]);

function barWidth(value, max) {
  const w = max > 0 ? (100 * value) / max : 0;
  return Math.round(Math.min(100, Math.max(1, w)) * 100) / 100;
}

function row({ label, value, max, share, keyClass = "", unit, text, rate }) {
  const cls = keyClass ? `ledger-key ${keyClass}` : "ledger-key";
  return (
    `<li class="ledger-row"><span class="${cls}">${label}</span>` +
    `<span class="ledger-value">${escape(text ?? (unit ? `${grouped(value)} ${unit(value)}` : grouped(value)))}</span>` +
    (share === null ? "" : `<span class="ledger-share">${share}%</span>`) +
    (rate ? `<span class="ledger-share" title="${rate} of visitors" aria-label="${rate} of visitors">${rate}</span>` : "") +
    `<span class="ledger-bar" style="width:${barWidth(value, max)}%" aria-hidden="true"></span></li>`
  );
}

// Largest remainder method: whole-percent shares that sum to exactly 100
// (all 0 when the list sums to 0). Ties go to the earlier item.
function shares(items) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!(total > 0)) return items.map(() => 0);
  const out = items.map((i) => Math.floor((100 * i.value) / total));
  const order = items
    .map((i, n) => ({ n, rem: (100 * i.value) % total }))
    .sort((a, b) => b.rem - a.rem || a.n - b.n);
  let left = 100 - out.reduce((a, v) => a + v, 0);
  for (const { n } of order) {
    if (left <= 0) break;
    out[n] += 1;
    left -= 1;
  }
  return out;
}

function list(items, limit, { shared = true, fixedMax } = {}) {
  const pct = shares(items);
  const shown = items.slice(0, limit);
  const max = fixedMax ?? Math.max(0, ...shown.map((i) => i.value));
  const cls = shared ? "ledger-rows" : "ledger-rows ledger-rows--plain";
  return `<ul class="${cls}">${shown.map((i, n) => row({ ...i, max, share: shared ? pct[n] : null })).join("")}</ul>`;
}

const empty = () => `<p class="ledger-empty">${EMPTY_TEXT}</p>`;

function section(name, head, body) {
  return `<section class="ledger-section ledger-section--${name}">${head}${body}</section>`;
}

function heading(title, extra = "") {
  return `<div class="ledger-head"><h2 class="ledger-title">${escape(title)}</h2>${extra}</div>`;
}

const DEVICES = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet", unknown: "Unknown" };

function referrerLabel(key) {
  const direct = key === "" || key === "(none)";
  return `${sourceIcon(key)}<span>${direct ? "Direct" : escape(key)}</span>`;
}

function countryLabel(c) {
  const flag = c.key ? `<i class="ledger-flag" aria-hidden="true">${flagOf(c.key)}</i>` : "";
  return `${flag}<span>${escape(c.name)}</span>`;
}

function plain(rows, limit, labelOf, keyClass) {
  const items = sorted(rows).map((r) => ({ label: labelOf(r), value: visitorsOf(r), keyClass }));
  return items.length ? list(items, limit) : empty();
}

const deviceName = (key) => (Object.hasOwn(DEVICES, key) ? DEVICES[key] : escape(key));

function devices(stats) {
  const tabs = [
    ["browsers", "Browsers", stats.browsers, (r) => `${browserIcon(r.key)}<span>${escape(r.key)}</span>`],
    ["systems", "Systems", stats.oses, (r) => `${systemIcon(r.key)}<span>${escape(r.key)}</span>`],
    ["screens", "Screens", stats.devices, (r) => `${screenIcon(r.key)}<span>${deviceName(r.key)}</span>`],
  ];
  const head =
    `<div class="ledger-tabs" data-tabs role="tablist" aria-label="Devices">` +
    tabs
      .map(([id, title], n) => `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-${id}" aria-selected="${n === 0}"${n === 0 ? "" : ' tabindex="-1"'} aria-controls="ledger-panel-${id}">${title}</button>`)
      .join("") +
    `</div>`;
  const panels = tabs
    .map(([id, , rows, labelOf], n) => `<div role="tabpanel" id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"${n === 0 ? "" : " hidden"}>${plain(rows, SECOND_ROWS, labelOf)}</div>`)
    .join("");
  return section("devices", heading("Devices", head), panels);
}

function countryTabs() {
  const tab = (id, title, on) =>
    `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-${id}" aria-selected="${on}"${on ? "" : ' tabindex="-1"'} aria-controls="ledger-panel-${id}">${title}</button>`;
  return `<div class="ledger-tabs" data-tabs role="tablist" aria-label="Countries">${tab("map", "Map", true)}${tab("countries", "Countries", false)}</div>`;
}

function countryPanels(rows, places) {
  const mapBody = renderMap(rows) + (places.length ? "" : empty());
  return (
    `<div role="tabpanel" id="ledger-panel-map" class="ledger-map" aria-labelledby="ledger-tab-map">${mapBody}</div>` +
    `<div role="tabpanel" id="ledger-panel-countries" aria-labelledby="ledger-tab-countries" hidden>${places.length ? list(places, SECOND_ROWS) : empty()}</div>` +
    (places.length ? `<p class="ledger-note">${COUNTRIES_NOTE}</p>` : "")
  );
}

function sources(stats) {
  const refs = sorted(stats.referrers).map((r) => ({ label: referrerLabel(r.key), value: visitorsOf(r) }));
  const camps = sorted(stats.utmSources).map((r) => ({ label: `<span>${r.key === "(none)" ? "No campaign" : escape(r.key)}</span>`, value: visitorsOf(r) }));
  const tabs =
    `<div class="ledger-tabs" data-tabs role="tablist" aria-label="Sources">` +
    `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-referrers" aria-selected="true" aria-controls="ledger-panel-referrers">Referrers</button>` +
    `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-campaigns" aria-selected="false" tabindex="-1" aria-controls="ledger-panel-campaigns">Campaigns</button></div>`;
  const panel = (id, items, hidden) =>
    `<div role="tabpanel" id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"${hidden ? " hidden" : ""}>${items.length ? list(items, FIRST_ROWS) : empty()}</div>`;
  return section("sources", heading("Sources", tabs), panel("referrers", refs, false) + panel("campaigns", camps, true));
}

const RATE = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

// Share of the range's visitors who sent the event; "" (absent) when either count is 0 or missing.
function rateOf(visitors, total) {
  const v = Number(visitors);
  const t = Number(total);
  return v > 0 && t > 0 ? RATE.format(v / t) : "";
}

function events(stats) {
  const rows = stats.events;
  const totalVisitors = stats.total?.visitors;
  const items = (Array.isArray(rows) ? rows : []).map((e, i) => [e, i]).sort((a, b) => (Number(b[0].count) || 0) - (Number(a[0].count) || 0) || a[1] - b[1]).map((p) => p[0]);
  if (!items.length) {
    return `<section class="ledger-events ledger-events--empty"><h2 class="ledger-title">Events</h2><p class="ledger-line">No custom events in this period. Send the first one with <code>cea.track("signup")</code></p></section>`;
  }
  const list_ = list(
    items.map((e) => ({ label: `<span>${escape(e.name)}</span>`, value: Number(e.count) || 0, unit: (n) => (n === 1 ? "time" : "times"), rate: rateOf(e.visitors, totalVisitors) })),
    items.length,
    { shared: false },
  ).replace('class="ledger-rows ledger-rows--plain"', 'class="ledger-rows ledger-rows--plain ledger-rows--rates"');
  const note = `<span class="ledger-of">percent of visitors who sent the event</span>`;
  return `<section class="ledger-events">${heading("Events", note)}${list_}</section>`;
}

function rejectedNote(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const text =
    n === 1
      ? "1 beacon was turned away by the rate limit on these days."
      : `${n.toLocaleString("en-US")} beacons were turned away by the rate limit on these days.`;
  return `<p class="ledger-note ledger-rejected-note">${escape(text)}</p>`;
}

const num = (v) => Number(v) || 0;
const asList = (v) => (Array.isArray(v) ? v : []);
const pathLabel = (r) => `<span>${escape(r.key)}</span>`;

function pagesSection(s) {
  const exits = asList(s.exitPages)
    .map((r, i) => [r, i])
    .sort((a, b) => num(b[0].exits) - num(a[0].exits) || a[1] - b[1])
    .map(([r]) => ({ label: pathLabel(r), value: num(r.exits), keyClass: "ledger-path" }));
  const bounces = asList(s.pages)
    .map((r, i) => [r, i])
    .filter(([r]) => num(r.sessions) > 0)
    .sort((a, b) => num(b[0].sessions) - num(a[0].sessions) || a[1] - b[1])
    .map(([r]) => {
      const rate = Math.round((100 * num(r.bounces)) / num(r.sessions));
      return { label: pathLabel(r), value: rate, text: `${rate}%`, keyClass: "ledger-path" };
    });
  const tabs = [
    ["top-pages", "Top pages", plain(s.paths, FIRST_ROWS, pathLabel, "ledger-path")],
    ["exit-pages", "Exit pages", exits.length ? list(exits, FIRST_ROWS) : empty()],
    ["bounce-pages", "Bounce rate", bounces.length ? list(bounces, FIRST_ROWS, { shared: false, fixedMax: 100 }) : empty()],
  ];
  const head =
    `<div class="ledger-tabs" data-tabs role="tablist" aria-label="Pages">` +
    tabs
      .map(([id, title], n) => `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-${id}" aria-selected="${n === 0}"${n === 0 ? "" : ' tabindex="-1"'} aria-controls="ledger-panel-${id}">${title}</button>`)
      .join("") +
    `</div>`;
  const panels = tabs
    .map(([id, , body], n) => `<div role="tabpanel" id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"${n === 0 ? "" : " hidden"}>${body}</div>`)
    .join("");
  return section("pages", heading("Pages", head), panels);
}

export function renderGround(stats, { note } = {}) {
  const s = stats || {};
  const rows = countries(s.timeZones);
  const places = rows
    .map((c) => ({ label: countryLabel(c), value: Number(c.visitors) || 0 }))
    .sort((a, b) => b.value - a.value);

  const pages = pagesSection(s);
  const countriesSection = section("countries", heading("Countries", countryTabs()), countryPanels(rows, places));
  return (
    `<div class="ledger">` +
    (note ? `<p class="ledger-note ledger-range-note">${escape(note)}</p>` : "") +
    `<div class="ledger-cols">${pages}${sources(s)}</div>` +
    `<div class="ledger-strip">${countriesSection}${devices(s)}</div>` +
    events(s) +
    rejectedNote(s.rejected) +
    `</div>`
  );
}
