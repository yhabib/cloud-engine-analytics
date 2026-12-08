// Traffic sentence and bar chart for the landing page. Pure functions that return Html; no DOM access.
import { html } from "@cloud-engine-analytics/shared/ui/html.ts";
import { buckets, formatNumber } from "@cloud-engine-analytics/shared/range.ts";
import { formatMetric, metricValue, unitOf } from "@cloud-engine-analytics/shared/metrics.ts";
import type { Html } from "@cloud-engine-analytics/shared/ui/html.ts";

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

export type PanelRange = "7d" | "30d";
export type PanelMetric = "visitors" | "views" | "sessions" | "views-per-session" | "bounce-rate";

export const PANEL_METRICS: readonly { id: PanelMetric; label: string }[] = [
  { id: "visitors", label: "Visitors" },
  { id: "views", label: "Page views" },
  { id: "sessions", label: "Sessions" },
  { id: "views-per-session", label: "Views per session" },
  { id: "bounce-rate", label: "Bounce rate" },
];

export type PanelCount = { views: number; sessions: number; visitors: number; bounces: number };
export type PanelDay = PanelCount & { day: number };
export type PanelStats = {
  from?: number;
  to?: number;
  total?: Partial<PanelCount>;
  days?: ({ day: number } & Partial<PanelCount>)[];
};

export function panelDays(stats: PanelStats | null | undefined, range: PanelRange): PanelDay[] {
  const { from, to, days } = stats ?? {};
  if (from === undefined || to === undefined) return [];

  // The shared bucketing code also accepts rows with missing counts at runtime.
  const rows = buckets(days as Parameters<typeof buckets>[0], "30d", from, to).map(
    ({ views, sessions, visitors, bounces }, index) => ({ day: from + index, views, sessions, visitors, bounces }),
  );
  return range === "7d" ? rows.slice(-7) : rows;
}

const numberOrZero = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export function panelTotal(stats: PanelStats | null | undefined, range: PanelRange): PanelCount {
  if (range === "30d") {
    const { views, sessions, visitors, bounces } = stats?.total ?? {};
    return {
      views: numberOrZero(views),
      sessions: numberOrZero(sessions),
      visitors: numberOrZero(visitors),
      bounces: numberOrZero(bounces),
    };
  }

  const total = { views: 0, sessions: 0, visitors: 0, bounces: 0 };
  for (const row of panelDays(stats, "7d")) {
    total.views += row.views;
    total.sessions += row.sessions;
    total.visitors += row.visitors;
    total.bounces += row.bounces;
  }
  return total;
}

export function panelValues(days: PanelDay[], metric: PanelMetric): number[] {
  return days.map((day) => metricValue(day, metric) ?? 0);
}

function panelChip(count: PanelCount, metric: PanelMetric): Html {
  const value = metricValue(count, metric);
  if (value === null) return html`<b>no bounce rate</b>`;

  const formatted = formatMetric(value, metric);
  const article = metric === "bounce-rate" ? (/^(8\d?|11|18)%$/.test(formatted) ? "an " : "a ") : "";
  return html`${article}<b>${formatted} ${unitOf(value, metric)}</b>`;
}

export function renderPanelSentence(total: PanelCount, metric: PanelMetric, range: PanelRange): Html {
  return html`This page had ${panelChip(total, metric)} in the <b>${range === "7d" ? "last 7 days" : "last 30 days"}</b>.`;
}

export function renderPanelDaySentence(day: PanelDay, metric: PanelMetric): Html {
  return html`This page had ${panelChip(day, metric)} on ${formatDay(day.day)}.`;
}

export function renderPanelTiles(total: PanelCount, metric: PanelMetric): Html {
  return html`${PANEL_METRICS.map(
    ({ id, label }) =>
      html`<button type="button" class="land-panel-tile" data-metric="${id}" aria-pressed="${id === metric}"><span>${label}</span><strong>${formatMetric(metricValue(total, id), id)}</strong></button>`,
  )}`;
}

export function renderPanelRange(range: PanelRange): Html {
  return html`<button type="button" class="land-panel-range-btn" data-range="7d" aria-pressed="${range === "7d"}">7 days<kbd>W</kbd></button>
  <button type="button" class="land-panel-range-btn" data-range="30d" aria-pressed="${range === "30d"}">30 days<kbd>T</kbd></button>`;
}

export function renderPanelBars(values: number[], you: boolean): Html {
  return html`${barPercents(values).map((height, index) => {
    const today = index === values.length - 1;
    const label =
      today && you
        ? html`<span class="land-panel-you">you<span class="land-panel-you-rest"> are in this bar</span></span>`
        : "";
    return html`<div class="land-panel-bar${today ? " land-panel-bar--today" : ""}" style="height:${Number(height.toFixed(2))}%;--i:${index}">${label}</div>`;
  })}`;
}

const axisDayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function renderPanelAxis(firstDay: number): Html {
  const date = new Date(firstDay * DAY_MS);
  const label = Number.isNaN(date.getTime()) ? "" : axisDayFormat.format(date);
  return html`<span>${label}</span><span>Today</span>`;
}

export function renderPanel(
  stats: PanelStats | null | undefined,
  { range, metric, you }: { range: PanelRange; metric: PanelMetric; you: boolean },
): Html {
  const total = panelTotal(stats, range);
  const days = panelDays(stats, range);
  const metricLabel = PANEL_METRICS.find(({ id }) => id === metric)?.label;
  return html`<div class="land-panel-top">
    <span class="land-panel-live"><i class="land-live-dot" aria-hidden="true"></i>Live. The real numbers of this page.</span>
    <div class="land-panel-range" role="group" aria-label="Range">${renderPanelRange(range)}</div>
  </div>
  <div class="land-panel-body">
    <p class="land-panel-sentence" aria-live="polite">${renderPanelSentence(total, metric, range)}</p>
    <div class="land-panel-tiles">${renderPanelTiles(total, metric)}</div>
    <div class="land-panel-chart" tabindex="0" role="img" aria-label="${metricLabel} of this page for each day. Use the arrow keys to read a day.">
      <div class="land-panel-bars land-panel-bars--grow">${renderPanelBars(panelValues(days, metric), you)}</div>
    </div>
    <div class="land-panel-axis">${renderPanelAxis(days[0]?.day ?? Number.NaN)}</div>
  </div>`;
}

export function showYouLabel({
  webdriver,
  ignore,
  hostname,
  todayVisitors,
}: {
  webdriver?: boolean;
  ignore?: string | null;
  hostname: string;
  todayVisitors: number;
}): boolean {
  const local = /^(|(.*\.)?localhost|0\.0\.0\.0|\[?::1]?)$|^127\./.test(hostname);
  return webdriver !== true && ignore !== "true" && !local && todayVisitors >= 1;
}

export function renderLiveNow(n: number): Html {
  if (!Number.isFinite(n) || n < 1) return html``;
  return html`<i class="land-live-dot" aria-hidden="true"></i>${formatNumber(n)} ${n === 1 ? "visitor" : "visitors"} now`;
}
