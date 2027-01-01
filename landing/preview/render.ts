// The live dashboard panel for the landing page. Pure functions that return Html; no DOM access.
import { html } from "@cloud-engine-analytics/shared/ui/html.ts";
import { buckets } from "@cloud-engine-analytics/shared/range.ts";
import { formatMetric, metricValue, unitOf } from "@cloud-engine-analytics/shared/metrics.ts";
import type { Html } from "@cloud-engine-analytics/shared/ui/html.ts";

const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const formatDay = (day: unknown) => {
  const d = new Date(Number(day) * DAY_MS);
  return Number.isNaN(d.getTime()) ? "" : dayFormat.format(d);
};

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

/** The value of each day for a metric. null when the metric has no value: a gap in the line, not a zero. */
export function panelValues(days: PanelDay[], metric: PanelMetric): (number | null)[] {
  return days.map((day) => metricValue(day, metric));
}

/** The index of the first day with data. The days before it have no line. -1 when no day has data. */
export function firstDataIndex(days: PanelDay[]): number {
  return days.findIndex((day) => day.views > 0 || day.visitors > 0);
}

/**
 * Top of the scale: the first of 1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8 times a power of ten
 * at or above max. With whole (a count) the half must be a whole number too. The dashboard has the same rule.
 */
export function niceMax(max: number, whole: boolean): number {
  const x = max > 0 ? max : 1;
  const p = 10 ** Math.floor(Math.log10(x));
  for (const q of [p, 10 * p]) {
    for (const s of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8]) {
      const v = Number((s * q).toPrecision(3));
      if (v >= x && (!whole || Number.isInteger(v / 2))) return v;
    }
  }
  return 20 * p;
}

export function scaleTop(values: readonly (number | null)[], metric: PanelMetric): number {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  if (metric === "bounce-rate") return Math.min(1, niceMax(max, false));
  return niceMax(max, metric !== "views-per-session");
}

/** A point in percent of the plot: x from the left, y from the top. */
export type PanelPoint = { x: number; y: number };

const round = (n: number) => Number(n.toFixed(2));

/** A point in the middle of the slot of each day. null for a null value. */
export function panelPoints(values: readonly (number | null)[], top: number): (PanelPoint | null)[] {
  const n = values.length;
  return values.map((v, i) =>
    v === null
      ? null
      : { x: round(((i + 0.5) / n) * 100), y: round(100 - (top > 0 ? Math.min(1, Math.max(0, v / top)) : 0) * 100) },
  );
}

// The plot is 1000 units wide and 100 units high. The style stretches it, and the strokes keep their width.
const PLOT_WIDTH = 1000;
// With this many points or fewer, each point gets a dot.
const DOTS_UP_TO = 6;

/**
 * The line of the days as SVG paths. Each run of points with no gap is one line and one area down to the zero line.
 * The segment that ends at the last point (today, the day that still fills) is in `dotted`, not in `line`.
 * `dots` holds the points to mark: each one when there are few, and each point that stands alone.
 */
export function lineShape(points: readonly (PanelPoint | null)[]) {
  const few = points.filter(Boolean).length <= DOTS_UP_TO;
  const partial = points.length - 1;
  let line = "";
  let dotted = "";
  let area = "";
  const dots: number[] = [];
  points.forEach((point, i) => {
    if (!point) return;
    const before = points[i - 1];
    const after = points[i + 1];
    const x = round((point.x / 100) * PLOT_WIDTH);
    const at = `${x} ${point.y}`;
    // The end of a solid line of one point has no segment to show it.
    const alone = !before && (!after || (i + 1 === partial && !points[i + 2]));
    if (before && !after && i === partial) dotted = `M${round((before.x / 100) * PLOT_WIDTH)} ${before.y}L${at}`;
    else if (!alone) line += (before ? "L" : "M") + at;
    if (before || after) area += `${before ? "L" : `M${x} 100L`}${at}${after ? "" : `L${x} 100Z`}`;
    if (few || alone) dots.push(i);
  });
  return { line, dotted, area, dots };
}

export function renderPanelTiles(total: PanelCount | null, metric: PanelMetric): Html {
  return html`${PANEL_METRICS.map(
    ({ id, label }) =>
      html`<button type="button" class="land-panel-tile" data-metric="${id}" aria-pressed="${id === metric}"><span>${label}</span><strong>${total ? formatMetric(metricValue(total, id), id) : "–"}</strong></button>`,
  )}`;
}

export function renderPanelRange(range: PanelRange): Html {
  return html`<button type="button" class="land-panel-range-btn" data-range="7d" aria-pressed="${range === "7d"}">7 days</button>
  <button type="button" class="land-panel-range-btn" data-range="30d" aria-pressed="${range === "30d"}">30 days</button>`;
}

const shortWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** One label for each day, as the dashboard writes them: the weekdays of a week, each seventh date of a month. */
export function panelAxisLabels(days: PanelDay[], range: PanelRange): string[] {
  const n = days.length;
  return days.map(({ day }, i) => {
    if (i === n - 1) return "Today";
    const date = new Date(day * DAY_MS);
    if (range === "7d") return shortWeekday.format(date);
    return i % 7 === 0 && i < n - 3 ? shortDate.format(date) : "";
  });
}

export function renderPanelAxis(days: PanelDay[], range: PanelRange): Html {
  const n = days.length;
  return html`${panelAxisLabels(days, range).map((label, i) =>
    !label
      ? ""
      : i === n - 1
        ? html`<span class="land-panel-axis-label land-panel-axis-label--end">${label}</span>`
        : html`<span class="land-panel-axis-label" style="left:${round((i / n) * 100)}%">${label}</span>`,
  )}`;
}

/** The text of one day: "Monday, Dec 7: 14 visitors." */
export function panelDayText(day: PanelDay, value: number | null, metric: PanelMetric): string {
  const text = value === null ? "no data" : `${formatMetric(value, metric)} ${unitOf(value, metric)}`;
  return `${formatDay(day.day)}: ${text}.`;
}

/** The guide line, the point and the tip of the day under the pointer. */
export function renderPanelHover(
  days: PanelDay[],
  values: readonly (number | null)[],
  metric: PanelMetric,
  index: number,
): Html {
  const day = days[index];
  if (!day) return html``;
  const value = values[index] ?? null;
  const point = panelPoints(values, scaleTop(values, metric))[index];
  const x = round(((index + 0.5) / days.length) * 100);
  const side = index >= days.length / 2 ? " land-panel-tip--left" : "";
  return html`<i class="land-panel-guide" style="left:${x}%"></i>${
    point ? html`<i class="land-panel-dot land-panel-dot--on" style="left:${point.x}%;top:${point.y}%"></i>` : ""
  }<div class="land-panel-tip${side}" style="left:${x}%"><span class="land-panel-tip-date">${formatDay(day.day)}</span><span class="land-panel-tip-val">${
    value === null
      ? html`<span>No data</span>`
      : html`<b>${formatMetric(value, metric)}</b> <span>${unitOf(value, metric)}</span>`
  }</span>${index === days.length - 1 ? html`<span class="land-panel-tip-note">Today so far</span>` : ""}</div>`;
}

/** The days of a range and the value of each day. A day before the first stored day has null: a gap, not a zero. */
export function panelSeries(stats: PanelStats | null | undefined, range: PanelRange, metric: PanelMetric) {
  const days = panelDays(stats, range);
  const month = panelDays(stats, "30d");
  const first = firstDataIndex(month);
  const lead = first < 0 ? days.length : Math.max(0, first - (month.length - days.length));
  const values = panelValues(days, metric).map((value, i) => (i < lead ? null : value));
  return { days, values, lead };
}

/** loading: the frame before the numbers arrive. failed: the numbers did not arrive. */
export type PanelStatus = "loading" | "ready" | "failed";

function renderPanelPlot(values: (number | null)[], metric: PanelMetric, you: boolean): Html {
  const top = scaleTop(values, metric);
  const points = panelPoints(values, top);
  const shape = lineShape(points);
  const last = points.at(-1);
  return html`<svg class="land-panel-svg" viewBox="0 0 ${PLOT_WIDTH} 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="land-panel-fill" x2="0" y2="1"><stop class="land-panel-fill-top" /><stop class="land-panel-fill-end" offset="1" /></linearGradient></defs>
      ${shape.area ? html`<path class="land-panel-area" d="${shape.area}" fill="url(#land-panel-fill)" />` : ""}
      ${shape.line ? html`<path class="land-panel-line" d="${shape.line}" />` : ""}
      ${shape.dotted ? html`<path class="land-panel-line land-panel-line--partial" d="${shape.dotted}" />` : ""}
    </svg>
    ${shape.dots.map((i) => {
      const point = points[i] as PanelPoint;
      const partial = i === points.length - 1 ? " land-panel-dot--partial" : "";
      return html`<i class="land-panel-dot${partial}" style="left:${point.x}%;top:${point.y}%"></i>`;
    })}
    ${
      you && last
        ? html`<span class="land-panel-you" style="top:${last.y}%">you<span class="land-panel-you-rest"> are in this number</span></span>`
        : ""
    }`;
}

export function renderPanel(
  stats: PanelStats | null | undefined,
  {
    range,
    metric,
    you = false,
    status = "ready",
  }: { range: PanelRange; metric: PanelMetric; you?: boolean; status?: PanelStatus },
): Html {
  const ready = status === "ready";
  const { days, values, lead } = ready ? panelSeries(stats, range, metric) : { days: [], values: [], lead: 0 };
  const top = scaleTop(values, metric);
  const metricLabel = PANEL_METRICS.find(({ id }) => id === metric)?.label;
  // The top of the scale, the half and the zero line.
  const lines = [
    { at: "top", label: formatMetric(top, metric) },
    { at: "half", label: formatMetric(top / 2, metric) },
    { at: "zero", label: formatMetric(0, metric) },
  ];
  const empty = ready && lead >= days.length;
  // The note of the first stored day needs the room of the days before it.
  const share = empty ? 0 : lead / days.length;
  const note = empty
    ? "No data yet."
    : share >= 0.25
      ? `No data before ${shortDate.format(new Date(days[lead].day * DAY_MS))}`
      : "";
  const noteClass = share >= 0.5 ? " land-panel-note--wide" : share > 0 ? " land-panel-note--lead" : "";
  // With no numbers, the head says it, and nothing on the panel is "live".
  const head =
    status === "failed"
      ? html`<span class="land-panel-live">The numbers of this page are not available now.</span>`
      : html`<span class="land-panel-live"><i class="land-live-dot" aria-hidden="true"></i>Live. The real numbers of this page.</span>`;
  return html`<div class="land-panel-top">
    ${head}
    <div class="land-panel-range" role="group" aria-label="Range">${renderPanelRange(range)}</div>
  </div>
  <div class="land-panel-tiles" role="group" aria-label="Metrics">${renderPanelTiles(ready ? panelTotal(stats, range) : null, metric)}</div>
  <div class="land-panel-chart" tabindex="0" role="group" aria-label="${metricLabel} of this page for each day. Use the arrow keys to read a day.">
    ${lines.map(
      ({ at, label }) =>
        html`<div class="land-panel-grid land-panel-grid--${at}"><span class="land-panel-grid-label">${ready ? label : ""}</span></div>`,
    )}
    <div class="land-panel-plot">
    ${ready ? renderPanelPlot(values, metric, you) : ""}
    <div class="land-panel-hover"></div>
    </div>
    ${note ? html`<span class="land-panel-note${noteClass}">${note}</span>` : ""}
  </div>
  <div class="land-panel-axis"><div class="land-panel-axis-track">${renderPanelAxis(days, range)}</div></div>
  <p class="land-sr land-panel-say" aria-live="polite"></p>`;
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
