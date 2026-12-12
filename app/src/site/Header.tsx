import { durationTotals } from "@cloud-engine-analytics/shared/metrics.ts";
import type { ComponentChildren, Ref } from "preact";
import { useContext, useEffect } from "preact/hooks";
import { Chevron, type MenuHandle, type MenuItem, Menu } from "../components/Menu.tsx";
import { articleFor, headline, subline } from "../lib/headline.ts";
import { chartMetric, daysOf, kindOf, seriesOf } from "../lib/series.ts";
import {
  type Bucket,
  CUSTOM_RANGE,
  DEFAULT_RANGE,
  formatMetric,
  METRICS,
  metricValue,
  NOTE_RANGE,
  RANGES,
  type SiteTimeZone,
  unitOf,
} from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import { hourDay, hourLabel, zoneName } from "../lib/zone.ts";
import { ChartContext } from "./scrub.ts";
import type { SiteActions, SiteState } from "./types.ts";

const IN_THE = new Set(["7d", "30d", "12m"]);
const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "short",
  day: "numeric",
});
const isoFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const shortDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const monthFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });
const fmtIso = (day: number) => isoFormat.format(new Date(day * DAY_MS));

function rangeOf(rangeId: string | undefined) {
  return (
    RANGES.find((r) => r.id === rangeId) ?? (RANGES.find((r) => r.id === DEFAULT_RANGE) as (typeof RANGES)[number])
  );
}

export function pageTitle({ site, rangeId }: { site?: string | null; rangeId?: string } = {}): string {
  if (!site) return "Dashboard";
  return `${site} · ${rangeOf(rangeId).label}`;
}

const hh = (h: number) => String(h % 24).padStart(2, "0");

// The words after the metric for one bar.
function when(bucket: Bucket, kind: string | null, rangeId: string, zone: "local" | "utc", site: SiteTimeZone) {
  const date = new Date((bucket.start as number) * DAY_MS);
  if (bucket.hour != null && zone === "local") {
    return `from ${hourLabel(bucket.hour, zone, site)} to ${hourLabel(bucket.hour + 1, zone, site)} on ${hourDay(bucket.hour, zone, site)} (${zoneName(zone, site)})`;
  }
  if (bucket.hour != null) return `from ${hh(bucket.hour)}:00 to ${hh(bucket.hour + 1)}:00 UTC`;
  if (bucket.minute != null) return `at ${bucket.label} UTC`;
  if (kind === "month" || rangeId === "12m") return `in ${monthFormat.format(date)}`;
  return (
    <>
      on <span class="say-day">{dayFormat.format(date)}</span>
    </>
  );
}

export function Header(props: {
  state: SiteState;
  actions: SiteActions;
  // Opens the custom range dialog.
  onCustom: () => void;
  // Opens the site switcher under the site name; without it the name is plain text.
  onSite?: (anchor: HTMLElement) => void;
  metricMenu?: Ref<MenuHandle>;
  stale?: boolean;
  // Goes between the sentence and the change sentence: the live count.
  children?: ComponentChildren;
}) {
  const { state, actions, onCustom, onSite, metricMenu, stale, children } = props;
  const { bucket } = useContext(ChartContext);
  const { stats, site } = state;
  const today = siteToday(state.siteZone);
  const kind = kindOf(state, today);

  useEffect(() => {
    document.title = pageTitle({ site, rangeId: state.range });
  }, [site, state.range]);

  const siteChip = onSite ? (
    <button type="button" class="say-tok" aria-haspopup="menu" onClick={(e) => onSite(e.currentTarget)}>
      {site}
      <Chevron />
    </button>
  ) : (
    site
  );

  let sentence: ComponentChildren;
  let showDot = false;
  const live = state.live ?? state.realtime?.live ?? 0;
  if (!stats) {
    sentence = site ? siteChip : "Dashboard";
  } else {
    const duration = durationTotals(stats.days, stats.durations);
    const total = { ...stats.total, seconds: duration.seconds, durationSessions: duration.durationSessions };
    const metric = bucket ? chartMetric(state, kind) : state.metric;
    const shown = bucket ?? total;
    const value = metricValue(shown, metric);
    const noValue =
      (metric === "bounce-rate" || metric === "visit-duration") && (value === null || value === undefined);
    const allowDuration = kind === "day" || kind === "month";
    const activeMenuMetric = allowDuration ? state.metric : chartMetric(state, kind);
    const metricItems: MenuItem[] = METRICS.filter((m) => allowDuration || m.id !== "visit-duration").map((m) => ({
      value: m.id,
      label: m.unit[0]?.toUpperCase() + m.unit.slice(1),
      note: formatMetric(metricValue(total, m.id), m.id),
      checked: m.id === activeMenuMetric,
    }));
    const metricChip = (
      <Menu items={metricItems} onPick={actions.selectMetric} handle={metricMenu} label="Metric">
        <span class="say-num">{noValue ? "no" : formatMetric(value, metric)}</span> {unitOf(value, metric)}
      </Menu>
    );
    const rangeItems: MenuItem[] = [...RANGES, CUSTOM_RANGE].map((r) => ({
      value: r.id,
      label: r.label,
      key: r.key,
      group: r.group,
      checked: r.id === state.range,
    }));
    const pickRange = (id: string) => (id === CUSTOM_RANGE.id ? onCustom() : actions.selectRange(id));
    const rangeChip = (phrase: string) => (
      <Menu items={rangeItems} onPick={pickRange} label="Range">
        {phrase}
      </Menu>
    );
    const had = (
      <>
        {siteChip} had {articleFor(value, metric)}
        {metricChip}
        <br class="say-br" />{" "}
      </>
    );
    const days = daysOf(state);
    if (!bucket && state.range === "realtime") {
      const h = headline({ rangeId: "realtime", metric: state.metric, total: stats.total, live });
      showDot = true;
      sentence = (
        <>
          {siteChip} {h.verb} <span class="say-num">{h.num}</span> {h.unit} {rangeChip(h.phrase)}.
        </>
      );
    } else if (bucket) {
      sentence = (
        <>
          {had}
          {when(bucket, kind, state.range, state.zone, state.siteZone)}.
        </>
      );
    } else if (state.range === CUSTOM_RANGE.id && state.from !== null && state.to !== null) {
      const phrase =
        state.from === state.to ? `on ${fmtIso(state.from)}` : `from ${fmtIso(state.from)} to ${fmtIso(state.to)}`;
      sentence = (
        <>
          {had}
          {rangeChip(phrase)}.
        </>
      );
    } else if (state.range === NOTE_RANGE && days) {
      const phrase = `${shortDay.format(new Date(days.from * DAY_MS))} to ${shortDay.format(new Date(days.to * DAY_MS))}`;
      sentence = (
        <>
          {had}from {rangeChip(phrase)}.
        </>
      );
    } else {
      const range = rangeOf(state.range);
      sentence = (
        <>
          {had}
          {IN_THE.has(range.id) ? "in the " : ""}
          {rangeChip(range.phrase)}.
        </>
      );
    }
  }

  let line: ReturnType<typeof subline> | null = null;
  if (stats) {
    const duration = durationTotals(stats.days, stats.durations);
    const current = { ...(state.current?.total ?? stats.total), ...duration };
    const previousRows = state.previousRows?.kind === "days" ? state.previousRows : null;
    const prevDuration = previousRows ? durationTotals(previousRows.days, previousRows.durations) : null;
    const previous = state.previous?.total
      ? { ...state.previous.total, ...(kind === "day" || kind === "month" ? prevDuration : null) }
      : null;
    line = subline({
      rangeId: state.range,
      metric: state.metric,
      current,
      previous,
      days: state.from !== null && state.to !== null ? state.to - state.from + 1 : 1,
      series: kind === "day" ? seriesOf(state, kind, today, Date.now()) : [],
    });
  }
  const colour = line?.change?.good == null ? null : line.change.good ? "say-change-good" : "say-change-bad";

  return (
    <>
      <h1 class="say-h1" id="say">
        {showDot && <span class="dash-live-dot say-live-dot" aria-hidden="true" />}
        {sentence}
      </h1>
      {!showDot && children}
      <p class={stale ? "say-change is-stale" : "say-change"} id="change">
        {line?.change && (colour ? <span class={colour}>{line.change.text}</span> : line.change.text)}
        {line?.rest}
        {line?.best && (line.change || line.rest ? ` ${line.best}` : line.best)}
      </p>
    </>
  );
}
