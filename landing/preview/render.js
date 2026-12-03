// Traffic sentence and bar chart for the landing page. Pure functions that return strings; no DOM access.
import { escape } from "../../app/dashboard/chart.js";
import { buckets, formatNumber } from "../../app/dashboard/range.js";

const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

const count = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const visitors = (v) => `${escape(formatNumber(count(v)))} ${count(v) === 1 ? "visitor" : "visitors"}`;

/** The 30 daily visitor values from..to, missing days as 0. */
export function dailyVisitors(stats) {
  const s = stats ?? {};
  return buckets(s.days ?? [], "30d", s.from, s.to).map((b) => count(b.visitors));
}

/** The 30-day sentence. */
export function renderSentence(total) {
  return `This page had <b>${visitors(total)}</b> in the last 30 days.`;
}

const formatDay = (day) => {
  const d = new Date(Number(day) * DAY_MS);
  return Number.isNaN(d.getTime()) ? "" : dayFormat.format(d);
};

/** The sentence for one day. */
export function renderDaySentence(value, day) {
  return `This page had <b>${visitors(value)}</b> on ${escape(formatDay(day))}.`;
}

/** Bar heights in percent of the highest value. */
export function barPercents(values) {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? (v / max) * 100 : 0));
}

export function renderChart(values) {
  const bars = barPercents(values)
    .map((p) => `<div class="land-traffic-bar" style="height:${Number(p.toFixed(2))}%"></div>`)
    .join("");
  return (
    `<div class="land-traffic-chart" tabindex="0" role="img" aria-label="Visitors of this page for each day. Use the arrow keys to read a day.">` +
    `<div class="land-traffic-bars">${bars}</div></div>`
  );
}

export function renderPreview(stats) {
  const total = stats?.total?.visitors;
  return (
    `<p class="land-traffic-sentence" aria-live="polite">${renderSentence(total)}</p>` + renderChart(dailyVisitors(stats))
  );
}
