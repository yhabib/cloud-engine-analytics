// @ts-check
// The lower part of the dashboard: lists without cards. Pure functions that return Html.
import { html, raw } from "@cloud-engine-analytics/shared/ui/html.ts";
import { countries, flagOf } from "./countries.js";
import { renderMap } from "./map.js";
import { browserIcon, systemIcon, screenIcon, sourceIcon } from "./icons.js";

/** @typedef {import("@cloud-engine-analytics/shared/ui/html.ts").Html} Html */
/** @typedef {import("./types.js").Row} Row */
/** @typedef {import("./countries.js").CountryRow} CountryRow */
/** @typedef {{ label: Html, value: number, keyClass?: string, unit?: (n: number) => string, text?: string, rate?: string }} Item */
/** @typedef {[string, string, any, (r: Row) => Html]} LabelledTab any: the rows come from a report that may carry more lists than Stats */

const EMPTY_TEXT = "No data for this period.";
const COUNTRIES_NOTE = "Approximate, from the time zone.";
const FIRST_ROWS = 10;
const SECOND_ROWS = 5;

/** @param {unknown} v */
const grouped = (v) => (Number(v) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
/** @param {{ visitors?: unknown }} r */
const visitorsOf = (r) => Number(r.visitors) || 0;
/** @param {unknown} rows @returns {Row[]} */
const sorted = (rows) =>
  (Array.isArray(rows) ? rows : [])
    .map((r, i) => [r, i])
    .sort((a, b) => visitorsOf(b[0]) - visitorsOf(a[0]) || a[1] - b[1])
    .map((p) => p[0]);

/**
 * @param {number} value
 * @param {number} max
 */
function barWidth(value, max) {
  const w = max > 0 ? (100 * value) / max : 0;
  return Math.round(Math.min(100, Math.max(1, w)) * 100) / 100;
}

/** @param {Item & { max: number, share: number | null }} item */
function row({ label, value, max, share, keyClass = "", unit, text, rate }) {
  const cls = keyClass ? `ledger-key ${keyClass}` : "ledger-key";
  const shown = text ?? (unit ? `${grouped(value)} ${unit(value)}` : grouped(value));
  return html`<li class="ledger-row"><span class="${cls}">${label}</span><span class="ledger-value">${shown}</span>${share === null ? "" : html`<span class="ledger-share">${share}%</span>`}${rate ? html`<span class="ledger-share" title="${rate} of visitors" aria-label="${rate} of visitors">${rate}</span>` : ""}<span class="ledger-bar" style="width:${barWidth(value, max)}%" aria-hidden="true"></span></li>`;
}

// Largest remainder method: whole-percent shares that sum to exactly 100
// (all 0 when the list sums to 0). Ties go to the earlier item.
/** @param {{ value: number }[]} items */
function shares(items) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!(total > 0)) return items.map(() => 0);
  const out = items.map((i) => Math.floor((100 * i.value) / total));
  const order = items.map((i, n) => ({ n, rem: (100 * i.value) % total })).sort((a, b) => b.rem - a.rem || a.n - b.n);
  let left = 100 - out.reduce((a, v) => a + v, 0);
  for (const { n } of order) {
    if (left <= 0) break;
    out[n] += 1;
    left -= 1;
  }
  return out;
}

/**
 * @param {Item[]} items
 * @param {number} limit
 * @param {{ shared?: boolean, fixedMax?: number, rates?: boolean }} [options]
 */
function list(items, limit, { shared = true, fixedMax, rates = false } = {}) {
  const pct = shares(items);
  const shown = items.slice(0, limit);
  const max = fixedMax ?? Math.max(0, ...shown.map((i) => i.value));
  const cls = (shared ? "ledger-rows" : "ledger-rows ledger-rows--plain") + (rates ? " ledger-rows--rates" : "");
  return html`<ul class="${cls}">${shown.map((i, n) => row({ ...i, max, share: shared ? pct[n] : null }))}</ul>`;
}

const empty = () => html`<p class="ledger-empty">${EMPTY_TEXT}</p>`;

/**
 * @param {string} name
 * @param {Html} head
 * @param {Html | Html[]} body
 */
function section(name, head, body) {
  return html`<section class="ledger-section ledger-section--${name}">${head}${body}</section>`;
}

/**
 * @param {string} title
 * @param {Html} [extra]
 */
function heading(title, extra = html``) {
  return html`<div class="ledger-head"><h2 class="ledger-title">${title}</h2>${extra}</div>`;
}

/** @type {Record<string, string>} */
const DEVICES = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet", unknown: "Unknown" };

/** @param {string} key */
function referrerLabel(key) {
  const direct = key === "" || key === "(none)";
  return html`${sourceIcon(key)}<span>${direct ? "Direct" : key}</span>`;
}

/** @param {CountryRow} c */
function countryLabel(c) {
  const flag = c.key ? html`<i class="ledger-flag" aria-hidden="true">${flagOf(c.key)}</i>` : "";
  return html`${flag}<span>${c.name}</span>`;
}

/**
 * @param {unknown} rows
 * @param {number} limit
 * @param {(r: Row) => Html} labelOf
 * @param {string} [keyClass]
 */
function plain(rows, limit, labelOf, keyClass) {
  const items = sorted(rows).map((r) => ({ label: labelOf(r), value: visitorsOf(r), keyClass }));
  return items.length ? list(items, limit) : empty();
}

/** @param {string} key */
const deviceName = (key) => (Object.hasOwn(DEVICES, key) ? DEVICES[key] : key);

/** @param {any} stats any: see renderGround */
function devices(stats) {
  /** @type {LabelledTab[]} */
  const tabs = [
    ["browsers", "Browsers", stats.browsers, (r) => html`${browserIcon(r.key)}<span>${r.key}</span>`],
    ["systems", "Systems", stats.oses, (r) => html`${systemIcon(r.key)}<span>${r.key}</span>`],
    ["screens", "Screens", stats.devices, (r) => html`${screenIcon(r.key)}<span>${deviceName(r.key)}</span>`],
  ];
  const head = html`<div class="ledger-tabs" data-tabs role="tablist" aria-label="Devices">${tabs.map(([id, title], n) => ledgerTab(id, title, n === 0))}</div>`;
  const panels = tabs.map(([id, , rows, labelOf], n) => tabPanel(id, n === 0, plain(rows, SECOND_ROWS, labelOf)));
  return section("devices", heading("Devices", head), panels);
}

/**
 * @param {string} id
 * @param {string} title
 * @param {boolean} selected
 */
function ledgerTab(id, title, selected) {
  return html`<button type="button" class="ledger-tab" role="tab" id="ledger-tab-${id}" aria-selected="${selected}"${selected ? "" : raw(' tabindex="-1"')} aria-controls="ledger-panel-${id}">${title}</button>`;
}

/**
 * @param {string} id
 * @param {boolean} first
 * @param {Html} body
 */
function tabPanel(id, first, body) {
  return html`<div role="tabpanel" id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"${first ? "" : raw(" hidden")}>${body}</div>`;
}

function countryTabs() {
  return html`<div class="ledger-tabs" data-tabs role="tablist" aria-label="Countries">${ledgerTab("map", "Map", true)}${ledgerTab("countries", "Countries", false)}</div>`;
}

/**
 * @param {CountryRow[]} rows
 * @param {Item[]} places
 */
function countryPanels(rows, places) {
  const mapBody = html`${renderMap(rows)}${places.length ? "" : empty()}`;
  return html`<div role="tabpanel" id="ledger-panel-map" class="ledger-map" aria-labelledby="ledger-tab-map">${mapBody}</div><div role="tabpanel" id="ledger-panel-countries" aria-labelledby="ledger-tab-countries" hidden>${places.length ? list(places, SECOND_ROWS) : empty()}</div>${places.length ? html`<p class="ledger-note">${COUNTRIES_NOTE}</p>` : ""}`;
}

/** @param {any} stats any: see renderGround */
function sources(stats) {
  /** @param {string} fallback */
  const label = (fallback) => (/** @type {Row} */ r) => html`<span>${r.key === "(none)" ? fallback : r.key}</span>`;
  /** @type {LabelledTab[]} */
  const tabs = [
    ["referrers", "Referrers", stats.referrers, (r) => referrerLabel(r.key)],
    ["utm-sources", "Source", stats.utmSources, label("No source")],
    ["utm-mediums", "Medium", stats.utmMediums, label("No medium")],
    ["utm-campaigns", "Campaign", stats.utmCampaigns, label("No campaign")],
    ["refs", "Ref", stats.refs, label("No ref")],
  ];
  const head = html`<div class="ledger-tabs" data-tabs role="tablist" aria-label="Sources">${tabs.map(([id, title], n) => ledgerTab(id, title, n === 0))}</div>`;
  const panels = tabs.map(([id, , rows, labelOf], n) => tabPanel(id, n === 0, plain(rows, FIRST_ROWS, labelOf)));
  return section("sources", heading("Sources", head), panels);
}

const RATE = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

// Share of the range's visitors who sent the event; "" (absent) when either count is 0 or missing.
/**
 * @param {unknown} visitors
 * @param {unknown} total
 */
function rateOf(visitors, total) {
  const v = Number(visitors);
  const t = Number(total);
  return v > 0 && t > 0 ? RATE.format(v / t) : "";
}

/** @param {any} stats any: see renderGround */
function events(stats) {
  const rows = stats.events;
  const totalVisitors = stats.total?.visitors;
  const items = (Array.isArray(rows) ? rows : [])
    .map((e, i) => [e, i])
    .sort((a, b) => (Number(b[0].count) || 0) - (Number(a[0].count) || 0) || a[1] - b[1])
    .map((p) => p[0]);
  if (!items.length) {
    return html`<section class="ledger-events ledger-events--empty"><h2 class="ledger-title">Events</h2><p class="ledger-line">No custom events in this period. Send the first one with <code>cea.track("signup")</code></p></section>`;
  }
  const list_ = list(
    items.map((e) => ({
      label: html`<span>${e.name}</span>`,
      value: Number(e.count) || 0,
      unit: (/** @type {number} */ n) => (n === 1 ? "time" : "times"),
      rate: rateOf(e.visitors, totalVisitors),
    })),
    items.length,
    { shared: false, rates: true },
  );
  const note = html`<span class="ledger-of">percent of visitors who sent the event</span>`;
  return html`<section class="ledger-events">${heading("Events", note)}${list_}</section>`;
}

/** @param {unknown} value */
function rejectedNote(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return html``;
  const text =
    n === 1
      ? "1 beacon was turned away by the rate limit on these days."
      : `${n.toLocaleString("en-US")} beacons were turned away by the rate limit on these days.`;
  return html`<p class="ledger-note ledger-rejected-note">${text}</p>`;
}

/** @param {unknown} v */
const num = (v) => Number(v) || 0;
/** @param {unknown} v @returns {any[]} any: rows of lists that Stats does not declare */
const asList = (v) => (Array.isArray(v) ? v : []);
/** @param {Row} r */
const pathLabel = (r) => html`<span>${r.key}</span>`;

/** @param {any} s any: see renderGround */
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
  /** @type {[string, string, Html][]} */
  const tabs = [
    ["top-pages", "Top pages", plain(s.paths, FIRST_ROWS, pathLabel, "ledger-path")],
    ["exit-pages", "Exit pages", exits.length ? list(exits, FIRST_ROWS) : empty()],
    [
      "bounce-pages",
      "Bounce rate",
      bounces.length ? list(bounces, FIRST_ROWS, { shared: false, fixedMax: 100 }) : empty(),
    ],
  ];
  const head = html`<div class="ledger-tabs" data-tabs role="tablist" aria-label="Pages">${tabs.map(([id, title], n) => ledgerTab(id, title, n === 0))}</div>`;
  const panels = tabs.map(([id, , body], n) => tabPanel(id, n === 0, body));
  return section("pages", heading("Pages", head), panels);
}

/** @param {any} s any: see renderGround */
function placesSection(s) {
  const rows = countries(s.timeZones);
  const places = rows
    .map((c) => ({ label: countryLabel(c), value: Number(c.visitors) || 0 }))
    .sort((a, b) => b.value - a.value);
  return section("countries", heading("Countries", countryTabs()), countryPanels(rows, places));
}

/** @param {unknown} note */
const rangeNote = (note) => (note ? html`<p class="ledger-note ledger-range-note">${note}</p>` : "");

// One part of the report each, for the Preact page. Same markup as inside renderGround.
/** @param {any} stats any: see renderGround */
export const renderSources = (stats) => sources(stats || {});
/** @param {any} stats any: see renderGround */
export const renderPages = (stats) => pagesSection(stats || {});
/** @param {any} stats any: see renderGround */
export const renderDevices = (stats) => devices(stats || {});
/** @param {any} stats any: see renderGround */
export const renderPlaces = (stats) => placesSection(stats || {});
/**
 * The events, with the range note above them and the rejected note below.
 * @param {any} stats any: see renderGround
 * @param {{ note?: unknown }} [options]
 */
export const renderEvents = (stats, { note } = {}) =>
  html`${rangeNote(note)}${events(stats || {})}${rejectedNote((stats || {}).rejected)}`;

/**
 * @param {any} stats any: the report also carries `rejected`, which Stats does not list
 * @param {{ note?: unknown }} [options]
 */
export function renderGround(stats, { note } = {}) {
  const s = stats || {};
  return html`<div class="ledger">${rangeNote(note)}<div class="ledger-cols">${pagesSection(s)}${sources(s)}</div><div class="ledger-strip">${placesSection(s)}${devices(s)}</div>${events(s)}${rejectedNote(s.rejected)}</div>`;
}
