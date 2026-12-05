// The sentence at the top of the dashboard.
// Pure: returns HTML strings. Every value that comes from outside goes through escape.

import { escape } from "../lib/escape.js";
import { formatMetric, unitOf } from "./metrics.js";
import { RANGES, DEFAULT_RANGE } from "./range.js";
import { hourLabel, hourDay, zoneName } from "./zone.js";

const IN_THE = new Set(["7d", "30d", "12m"]);
const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "short",
  day: "numeric",
});
const isoFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const fmtIso = (day) => isoFormat.format(new Date(day * DAY_MS));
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

export function pageTitle({ site, rangeId } = {}) {
  if (!site) return "Dashboard";
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE);
  return `${site} \u00b7 ${range.label}`;
}

export function sayHtml({ site, metric, value, rangeId, bucket, kind, from, to, zone, timeZone } = {}) {
  const siteChip = chip("site", escape(site));
  const noRate = metric === "bounce-rate" && (value === null || value === undefined);
  const metricChip = chip(
    "metric",
    `<span class="say-num">${noRate ? "no" : escape(formatMetric(value, metric))}</span> ${escape(unitOf(value, metric))}`,
  );
  if (bucket) {
    const date = new Date(bucket.start * DAY_MS);
    const hh = (h) => String(h % 24).padStart(2, "0");
    const when =
      bucket.hour != null && zone === "local"
        ? `from ${escape(hourLabel(bucket.hour, zone, { timeZone }))} to ${escape(hourLabel(bucket.hour + 1, zone, { timeZone }))} on ${escape(hourDay(bucket.hour, zone, { timeZone }))} (${escape(zoneName(zone, { timeZone }))})`
        : bucket.hour != null
        ? `from ${hh(bucket.hour)}:00 to ${hh(bucket.hour + 1)}:00 UTC`
        : bucket.minute != null
          ? `at ${escape(bucket.label)} UTC`
          : kind === "month" || rangeId === "12m"
            ? `in ${monthFormat.format(date)}`
            : `on <span class="say-day">${dayFormat.format(date)}</span>`;
    return `${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${when}.`;
  }
  if (rangeId === "custom") {
    const phrase =
      from === to ? `on ${fmtIso(from)}` : `from ${fmtIso(from)} to ${fmtIso(to)}`;
    return `${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${chip("range", escape(phrase))}.`;
  }
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE);
  return `${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${IN_THE.has(range.id) ? "in the " : ""}${chip("range", escape(range.phrase))}.`;
}
