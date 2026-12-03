// The lower part of the dashboard: lists without cards. Pure functions that return strings.
import { escape } from "./chart.js";
import { countries } from "./countries.js";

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

function row({ label, value, max, share, keyClass = "" }) {
  const cls = keyClass ? `ledger-key ${keyClass}` : "ledger-key";
  return (
    `<li class="ledger-row"><span class="${cls}">${label}</span>` +
    `<span class="ledger-value">${escape(grouped(value))}</span>` +
    (share === null ? "" : `<span class="ledger-share">${share}%</span>`) +
    `<span class="ledger-bar" style="width:${barWidth(value, max)}%" aria-hidden="true"></span></li>`
  );
}

function list(items, limit, total, { shared = true } = {}) {
  const shown = items.slice(0, limit);
  const max = Math.max(0, ...shown.map((i) => i.value));
  const share = (v) => (shared ? (total > 0 ? Math.round((100 * v) / total) : 0) : null);
  const cls = shared ? "ledger-rows" : "ledger-rows ledger-rows--plain";
  return `<ul class="${cls}">${shown.map((i) => row({ ...i, max, share: share(i.value) })).join("")}</ul>`;
}

const empty = () => `<p class="ledger-empty">${EMPTY_TEXT}</p>`;

function section(name, head, body) {
  return `<section class="ledger-section ledger-section--${name}">${head}${body}</section>`;
}

function heading(title, extra = "") {
  return `<div class="ledger-head"><h2 class="ledger-title">${escape(title)}</h2>${extra}</div>`;
}

export function hostTile(host) {
  let h = 0;
  for (const ch of String(host)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return (h % 4) + 1;
}

const ARROW =
  '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M3 9L9 3M4.5 3H9v4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function referrerLabel(key) {
  if (key === "") return `<i class="ledger-tile ledger-tile--direct">${ARROW}</i><span>Direct</span>`;
  const letter = String(key).trim().charAt(0).toUpperCase();
  return `<i class="ledger-tile ledger-tile--${hostTile(key)}" aria-hidden="true">${escape(letter)}</i><span>${escape(key)}</span>`;
}

function countryLabel(c) {
  const code = c.key ? `<i class="ledger-code">${escape(c.key)}</i>` : "";
  return `${code}<span>${escape(c.name)}</span>`;
}

function plain(rows, limit, total, labelOf, keyClass) {
  const items = sorted(rows).map((r) => ({ label: labelOf(r), value: visitorsOf(r), keyClass }));
  return items.length ? list(items, limit, total) : empty();
}

function sources(stats, total) {
  const refs = sorted(stats.referrers).map((r) => ({ label: referrerLabel(r.key), value: visitorsOf(r) }));
  const camps = sorted(stats.utmSources).map((r) => ({ label: `<span>${escape(r.key)}</span>`, value: visitorsOf(r) }));
  const tabs =
    `<div class="ledger-tabs" data-tabs role="tablist" aria-label="Sources">` +
    `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-referrers" aria-selected="true" aria-controls="ledger-panel-referrers">Referrers</button>` +
    `<button type="button" class="ledger-tab" role="tab" id="ledger-tab-campaigns" aria-selected="false" tabindex="-1" aria-controls="ledger-panel-campaigns">Campaigns</button></div>`;
  const panel = (id, items, hidden) =>
    `<div role="tabpanel" id="ledger-panel-${id}" aria-labelledby="ledger-tab-${id}"${hidden ? " hidden" : ""}>${items.length ? list(items, FIRST_ROWS, total) : empty()}</div>`;
  return section("sources", heading("Sources", tabs), panel("referrers", refs, false) + panel("campaigns", camps, true));
}

function events(rows) {
  const items = (Array.isArray(rows) ? rows : []).map((e, i) => [e, i]).sort((a, b) => (Number(b[0].count) || 0) - (Number(a[0].count) || 0) || a[1] - b[1]).map((p) => p[0]);
  if (!items.length) {
    return `<section class="ledger-events ledger-events--empty"><h2 class="ledger-title">Events</h2><p class="ledger-line">No custom events in this period. Send the first one with <code>cea.track("signup")</code></p></section>`;
  }
  const list_ = list(
    items.map((e) => ({ label: `<span>${escape(e.name)}</span>`, value: Number(e.count) || 0 })),
    items.length,
    0,
    { shared: false },
  );
  return `<section class="ledger-events">${heading("Events")}${list_}</section>`;
}

export function renderGround(stats) {
  const s = stats || {};
  const total = Number(s.total?.visitors) || 0;
  const places = countries(s.timeZones)
    .map((c) => ({ label: countryLabel(c), value: Number(c.visitors) || 0 }))
    .sort((a, b) => b.value - a.value);

  const pages = section(
    "pages",
    heading("Pages", `<span class="ledger-of">by visitors</span>`),
    plain(s.paths, FIRST_ROWS, total, (r) => `<span>${escape(r.key)}</span>`, "ledger-path"),
  );
  const countriesSection = section(
    "countries",
    heading("Countries"),
    (places.length ? list(places, SECOND_ROWS, total) : empty()) + (places.length ? `<p class="ledger-note">${COUNTRIES_NOTE}</p>` : ""),
  );
  const simple = (name, title, rows) =>
    section(name, heading(title), plain(rows, SECOND_ROWS, total, (r) => `<span>${escape(r.key)}</span>`));

  return (
    `<div class="ledger">` +
    `<div class="ledger-cols">${pages}${sources(s, total)}</div>` +
    `<div class="ledger-strip">${countriesSection}${simple("browsers", "Browsers", s.browsers)}${simple("systems", "Systems", s.oses)}${simple("screens", "Screens", s.devices)}</div>` +
    events(s.events) +
    `</div>`
  );
}
