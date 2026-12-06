// Traffic sentence and bar chart for the landing page. Pure functions that return Html; no DOM access.
import { html } from "@cloud-engine-analytics/shared/ui/html.ts";
import { buckets, formatNumber } from "@cloud-engine-analytics/shared/range.ts";

/** The stats the preview reads. Fields may be missing. */
export type Stats = {
  from?: number;
  to?: number;
  total?: { visitors?: number };
  days?: { day: number; visitors?: number }[];
};

const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const count = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const visitors = (v: unknown) => `${formatNumber(count(v))} ${count(v) === 1 ? "visitor" : "visitors"}`;

/** The 30 daily visitor values from..to, missing days as 0. */
export function dailyVisitors(stats?: Stats | null) {
  const s = stats ?? {};
  return buckets((s.days ?? []) as Parameters<typeof buckets>[0], "30d", s.from ?? Number.NaN, s.to ?? Number.NaN).map(
    (b) => count(b.visitors),
  );
}

/** The 30-day sentence. */
export function renderSentence(total: unknown) {
  return html`This page had <b>${visitors(total)}</b> in the last 30 days.`;
}

const formatDay = (day: unknown) => {
  const d = new Date(Number(day) * DAY_MS);
  return Number.isNaN(d.getTime()) ? "" : dayFormat.format(d);
};

/** The sentence for one day. */
export function renderDaySentence(value: unknown, day: unknown) {
  return html`This page had <b>${visitors(value)}</b> on ${formatDay(day)}.`;
}

/** Bar heights in percent of the highest value. */
export function barPercents(values: number[]) {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? (v / max) * 100 : 0));
}

export function renderChart(values: number[]) {
  const bars = barPercents(values).map(
    (p) => html`<div class="land-traffic-bar" style="height:${Number(p.toFixed(2))}%"></div>`,
  );
  return html`<div class="land-traffic-chart" tabindex="0" role="img" aria-label="Visitors of this page for each day. Use the arrow keys to read a day."><div class="land-traffic-bars">${bars}</div></div>`;
}

export function renderPreview(stats?: Stats | null) {
  const total = stats?.total?.visitors;
  return html`<p class="land-traffic-sentence" aria-live="polite">${renderSentence(total)}</p>${renderChart(dailyVisitors(stats))}`;
}
