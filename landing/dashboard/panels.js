// Report HTML. Pure functions that return strings; no DOM access.
import { escape, lineChart, bar } from "./chart.js";
import { buckets, formatNumber } from "./range.js";
import { countries } from "./countries.js";

const MAX_ROWS = 10;
const EMPTY_TEXT = "No data for this period.";
const VISITORS_NOTE = "Visitors are counted per day, so one visitor on three days counts three times.";
const COUNTRIES_NOTE = "Based on the visitor's time zone, so countries are approximate.";

const n = (v) => escape(formatNumber(Number(v) || 0));

function tile(label, value, note = "") {
  return `<div class="dashboard__tile"><p class="dashboard__tile-label">${escape(label)}</p><p class="dashboard__tile-value">${n(value)}</p>${
    note ? `<p class="dashboard__note">${escape(note)}</p>` : ""
  }</div>`;
}

function card(title, body) {
  return `<section class="card"><div class="card__header"><h2 class="card__title">${escape(title)}</h2></div><div class="card__body">${body}</div></section>`;
}

function table(title, rows, keyHeader, keyOf) {
  const list = (Array.isArray(rows) ? rows : []).slice(0, MAX_ROWS);
  if (list.length === 0) {
    return `<div class="dashboard__table-block"><h3 class="dashboard__subtitle">${escape(title)}</h3><p class="dashboard__empty">${EMPTY_TEXT}</p></div>`;
  }
  const max = Math.max(0, ...list.map((r) => Number(r.views) || 0));
  const body = list
    .map(
      (r) =>
        `<tr><td class="key">${escape(keyOf(r))}</td><td>${bar(r.views, max)}</td><td class="num">${n(r.views)}</td><td class="num">${n(r.visitors)}</td></tr>`,
    )
    .join("");
  return `<div class="dashboard__table-block"><div class="table-wrap"><table class="table"><caption>${escape(title)}</caption><thead><tr><th scope="col">${escape(keyHeader)}</th><th scope="col"><span class="visually-hidden">Share of views</span></th><th scope="col" class="num">Views</th><th scope="col" class="num">Visitors</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
}

function eventsTable(rows) {
  const list = (Array.isArray(rows) ? rows : []).slice(0, MAX_ROWS);
  if (list.length === 0) {
    return `<div class="dashboard__table-block"><p class="dashboard__empty">${EMPTY_TEXT}</p></div>`;
  }
  const body = list
    .map((r) => `<tr><td class="key">${escape(r.name)}</td><td class="num">${n(r.count)}</td></tr>`)
    .join("");
  return `<div class="dashboard__table-block"><div class="table-wrap"><table class="table"><caption>Custom events</caption><thead><tr><th scope="col">Event</th><th scope="col" class="num">Count</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
}

const legendItem = (metric, label) =>
  `<li class="dashboard__legend-item"><svg class="dashboard__legend-swatch" viewBox="0 0 24 8" aria-hidden="true"><path class="chart__line chart__line--${metric}" d="M0 4H24"/></svg>${label}</li>`;

const direct = (r) => (r.key === "" ? "Direct" : r.key);
const plain = (r) => r.key;

export function renderReport(stats, rangeId) {
  const s = stats ?? {};
  const total = s.total ?? {};
  const series = buckets(s.days ?? [], rangeId, s.from, s.to);
  const tiles = `<div class="dashboard__tiles">${tile("Page views", total.views)}${tile("Sessions", total.sessions)}${tile("Visitors", total.visitors, VISITORS_NOTE)}</div>`;
  const over = card(
    "Over time",
    `${lineChart(series, { title: "Over time" })}<ul class="dashboard__legend">${legendItem("views", "Page views")}${legendItem("sessions", "Sessions")}${legendItem("visitors", "Visitors")}</ul>`,
  );
  const cards = [
    card("Top pages", table("Paths", s.paths, "Path", plain)),
    card(
      "Sources",
      table("Referrers", s.referrers, "Referrer", direct) + table("UTM sources", s.utmSources, "UTM source", plain),
    ),
    card(
      "Devices",
      table("Device types", s.devices, "Device", plain) +
        table("Browsers", s.browsers, "Browser", plain) +
        table("Operating systems", s.oses, "Operating system", plain),
    ),
    card("Custom events", eventsTable(s.events)),
    card(
      "Countries (approximate)",
      table("Countries", countries(s.timeZones ?? []), "Country", (r) => r.name) +
        `<p class="dashboard__note">${COUNTRIES_NOTE}</p>`,
    ),
  ];
  return `<div class="dashboard">${tiles}${over}<div class="dashboard__grid">${cards.join("")}</div></div>`;
}

export function renderLoading() {
  return `<div class="dashboard__state" aria-busy="true" role="status"><p>Loading…</p></div>`;
}

export function renderEmpty(message) {
  return `<div class="dashboard__state"><p>${escape(message)}</p></div>`;
}

export function renderError(message) {
  return `<div class="dashboard__state dashboard__state--error" role="alert"><p>${escape(message)}</p><button type="button" class="button" data-action="retry">Retry</button></div>`;
}
