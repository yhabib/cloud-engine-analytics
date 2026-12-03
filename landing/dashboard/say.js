// The sentence at the top of the dashboard and the line below it.
// Pure: returns HTML strings. Every value that comes from outside goes through escape.

import { escape } from "./chart.js";
import { METRICS } from "./metrics.js";
import { formatMetric, metricValue, unitOf } from "./metrics.js";
import { RANGES, DEFAULT_RANGE } from "./range.js";

const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "short",
  day: "numeric",
});
const monthFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });

const CHEVRON =
  '<svg class="say-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Breaks the sentence after the metric chip; say.css hides it below 900px.
const BREAK = '<br class="say-br"> ';

function chip(pick, inner) {
  return `<button type="button" class="say-tok" data-pick="${pick}" aria-haspopup="menu" aria-expanded="false">${inner}${CHEVRON}</button>`;
}

// "a 42%", "an 8%": the article follows the spoken number.
function articleFor(value, metric) {
  if (metric !== "bounce-rate" || value === null || value === undefined) return "";
  return /^(8\d?|11|18)%$/.test(formatMetric(value, metric)) ? "an " : "a ";
}

export function sayHtml({ site, metric, value, rangeId, bucket } = {}) {
  const siteChip = chip("site", escape(site));
  const noRate = metric === "bounce-rate" && (value === null || value === undefined);
  const metricChip = chip(
    "metric",
    `<span class="say-num">${noRate ? "no" : escape(formatMetric(value, metric))}</span> ${escape(unitOf(value, metric))}`,
  );
  if (bucket) {
    const date = new Date(bucket.start * DAY_MS);
    const when =
      rangeId === "12m"
        ? `in ${monthFormat.format(date)}`
        : `on <span class="say-day">${dayFormat.format(date)}</span>`;
    return `${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${when}.`;
  }
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE);
  return `${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}in the ${chip("range", escape(range.phrase))}.`;
}

const ARROW =
  '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 9.5 7 5l4 4.5"/></svg>';
const DOT = '<span class="say-dot" aria-hidden="true"></span>';

function deltaHtml(total, metric, prior, rangeId) {
  if (!prior) return "";
  const before = metricValue(prior, metric);
  if (!before) return "";
  const now = metricValue(total, metric);
  if (now === null || now === undefined) return "";
  const change = (now - before) / before;
  const n = Math.round(Math.abs(change) * 100);
  const up = change >= 0 || n === 0;
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE);
  const num = new Intl.NumberFormat("en-US").format(n);
  return `<span class="say-delta say-delta--${up ? "up" : "down"}">${ARROW}<span class="say-num">${num}% ${up ? "more" : "less"} than ${escape(range.before)}</span></span>${DOT}`;
}

export function subHtml(total, metric, { prior = null, rangeId } = {}) {
  const buttons = METRICS.filter((m) => m.id !== metric)
    .map((m) => {
      const value = metricValue(total, m.id);
      return `<button type="button" class="say-sub-btn" data-metric="${m.id}"><b class="say-num">${escape(formatMetric(value, m.id))}</b> ${escape(unitOf(value, m.id))}</button>`;
    })
    .join(DOT);
  return deltaHtml(total, metric, prior, rangeId) + buttons;
}
