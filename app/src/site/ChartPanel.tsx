import { type DurationSummary, durationTotals } from "@cloud-engine-analytics/shared/metrics.ts";
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { placeMenu } from "../components/Menu.tsx";
import { subline } from "../lib/headline.ts";
import { bucketKey, dataSinceLabel, firstDataIndex, partialIndex } from "../lib/plot.ts";
import { chartMetric, kindOf, previousSeriesOf, seriesOf } from "../lib/series.ts";
import { type Bucket, buckets, formatMetric, METRICS, NOTE_RANGE, RANGES, unitOf } from "../lib/shared.ts";
import { type DayTop, findSpikes, type Spike, weekdayOf } from "../lib/spikes.ts";
import { siteToday } from "../lib/site-zone.ts";
import { olderDaysNote, zoneNote } from "../lib/zone.ts";
import { useDayTop } from "./ChartTip.tsx";
import { MetricRow, VISITORS_NOTE } from "./MetricRow.tsx";
import { frameLine } from "./room.ts";
import { ChartContext } from "./scrub.ts";
import type { ChartView, SiteActions, SiteState, SiteStats } from "./types.ts";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86400000;
const DURATION_RULE =
  "Visit duration: the time from the first to the last page view of a visit. A visit with one page view counts as 0 seconds.";
const BOUNCE_RULE = "Bounce rate: the share of visits with one page view.";
const MINUTES_TITLE = "Page views per minute, last 30 minutes";
const durationDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

// The plot code loads with the page, while the data is on its way.
const chartCode = import("./Chart.tsx");
chartCode.catch(() => {});

export function ChartPanel({ state, actions }: { state: SiteState; actions: SiteActions }) {
  const mode = state.compare.mode;
  const [chart, setChart] = useState<typeof import("./Chart.tsx")>();
  const { Chart, ChartAxis } = chart ?? {};
  const [heat, setHeat] = useState<typeof import("./Heatmap.tsx")>();
  useEffect(() => {
    let active = true;
    chartCode.then(
      (module) => {
        if (active) setChart(module);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, []);
  const today = siteToday(state.siteZone);
  const { day, from, to, hours, realtime, stats, range, zone, siteZone, loading: stale } = state;
  const kind = kindOf(state, today);
  // Realtime and the note view have their own chart. The hour rows have no filter.
  const canPickView = !!kind && kind !== "minute" && range !== NOTE_RANGE;
  const filtered = state.filters.length > 0;
  const byHour = canPickView && !filtered && state.view === "hours";
  useEffect(() => {
    if (!byHour) return;
    let active = true;
    import("./Heatmap.tsx").then(
      (module) => {
        if (active) setHeat(module);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [byHour]);
  const metric = chartMetric(state, kind);
  const multiDayRange = kind !== "minute" && from !== null && to !== null && to > from;
  const duration = useMemo(() => durationTotals(stats?.days, stats?.durations), [stats?.days, stats?.durations]);
  const durationNote =
    duration.hasUncounted && duration.firstDay !== null
      ? `Visit duration is counted from ${durationDateFormat.format(new Date(duration.firstDay * DAY_MS))}.`
      : undefined;
  const fullSeries = useMemo(
    () => seriesOf({ range, day, from, to, hours, realtime, stats, metric, siteZone }, kind, today, Date.now()),
    [range, day, from, to, hours, realtime, stats, metric, siteZone, kind, today],
  );
  const fullPrevious = useMemo(
    () => previousSeriesOf({ range, previousRows: state.previousRows, siteZone }, kind),
    [range, state.previousRows, siteZone, kind],
  );
  // The first stored day of the site. With a filter, a day with no row is not a day with no data.
  const firstDay = useMemo(() => {
    if ((kind !== "day" && kind !== "month") || state.filters.length > 0 || state.recut || !state.baseline) return null;
    const days = state.baseline.filter((d) => d.views > 0 || d.visitors > 0).map((d) => d.day);
    return days.length ? Math.min(...days) : null;
  }, [kind, state.filters.length, state.recut, state.baseline]);
  // A site whose data fills less than half of the range: the chart starts at the first stored day.
  const lead = firstDataIndex(fullSeries, firstDay, kind === "month");
  const cut = lead > fullSeries.length / 2 ? lead : 0;
  // Data in one month only: one point says little, so the chart shows that month by day.
  const byDay = kind === "month" && cut > 0 && cut === fullSeries.length - 1 && firstDay !== null && !!stats;
  const plotKind = byDay ? "day" : kind;
  const series = useMemo(
    () => (byDay ? buckets(stats.days, "30d", firstDay, stats.to, stats.durations) : fullSeries.slice(cut)),
    [byDay, stats, firstDay, fullSeries, cut],
  );
  const previous = useMemo(() => (byDay ? [] : fullPrevious.slice(cut)), [byDay, fullPrevious, cut]);
  const partial = useMemo(
    () => (plotKind ? partialIndex(series, plotKind, today, Date.now()) : -1),
    [series, plotKind, today],
  );
  // A period before with no data draws no line and has no legend entry.
  const shownPrevious = useMemo(
    () => (mode !== "off" && previous.some((b) => b.views || b.sessions || b.visitors) ? previous : []),
    [mode, previous],
  );
  const hasNote = plotKind === "day" && state.notes.some((note) => series.some((b) => b.start === note.day));
  if (!stats || !kind || !plotKind) return null;

  const previousDuration =
    (kind === "day" || kind === "month") && state.previousRows?.kind === "days"
      ? durationTotals(state.previousRows.days, state.previousRows.durations)
      : null;
  // Realtime and the note view have no comparison. While a period loads, the period before is not known yet.
  // With a filter, a missing period before means "not stored", not "no data".
  const comparable =
    mode !== "off" &&
    kind !== "minute" &&
    range !== NOTE_RANGE &&
    !stale &&
    !state.previousUnread &&
    (state.compared !== null || state.filters.length === 0);
  const line = subline({
    rangeId: range,
    metric,
    current: {
      ...(state.current?.total ?? stats.total),
      seconds: duration.seconds,
      durationSessions: duration.durationSessions,
    },
    previous: state.previous?.total ? { ...state.previous.total, ...previousDuration } : null,
    compared: state.compared?.label ?? (comparable ? "the period before" : null),
    series: plotKind === "day" ? series : [],
  });
  const tone = line.change?.good == null ? undefined : line.change.good ? "overview-up" : "overview-down";
  const zoomable = plotKind === "day" && series.length > 2;
  const older = !state.recut && olderDaysNote(siteZone, from);
  return (
    <section class="panel overview" id="overview" aria-label="Overview">
      <ReportChart
        key={JSON.stringify([state.site, range, from, to, day, plotKind])}
        Chart={Chart}
        state={state}
        actions={actions}
        stats={stats}
        kind={plotKind}
        metric={metric}
        multiDayRange={multiDayRange}
        duration={duration}
        durationNote={durationNote}
        series={series}
        partial={partial}
        previous={shownPrevious}
        firstDay={firstDay}
        since={cut > 0 && firstDay !== null ? dataSinceLabel(firstDay) : ""}
        comparable={comparable}
        viewPicker={canPickView && <ViewPicker byHour={byHour} filtered={filtered} onPick={actions.selectView} />}
        heat={
          byHour &&
          (heat ? (
            <heat.Heatmap site={state.site} siteZone={siteZone} load={actions.hourly} />
          ) : (
            <div class="heat is-stale" id="heat" aria-busy="true" />
          ))
        }
      />
      {!byHour &&
        (ChartAxis ? (
          <ChartAxis series={series} range={range} kind={plotKind} zone={zone} site={siteZone} stale={stale} />
        ) : (
          <AxisFrame />
        ))}
      <div class="overview-foot">
        {byHour ? (
          <p class="overview-summary" id="heat-caption">
            Last 7 days. The canister keeps hours for 8 days.
          </p>
        ) : (
          <p class={stale ? "overview-summary is-stale" : "overview-summary"} id="change">
            {line.change && <span class={tone}>{line.change.text}</span>}
            {line.rest}
            {line.best && (
              <span class={line.change || line.rest ? "overview-best overview-best--more" : "overview-best"}>
                {line.change || line.rest ? ` ${line.best}` : line.best}
              </span>
            )}
          </p>
        )}
        <div class="overview-aside">
          {/* The empty scale keeps the info button at its place on a phone. */}
          {byHour && (heat ? <heat.HeatScale /> : <p class="heat-scale" />)}
          {!byHour && (
            <ChartLegend
              period={range === "custom" ? "This period" : (RANGES.find(({ id }) => id === range)?.label ?? "")}
              compared={
                shownPrevious.length === 0
                  ? null
                  : mode === "previous"
                    ? "Period before"
                    : mode === "year"
                      ? "Last year"
                      : (state.compared?.dates ?? null)
              }
              partial={partial >= 0 ? partialText(plotKind) : null}
              note={hasNote}
              onBack={range === "custom" ? () => actions.selectRange("30d") : undefined}
            />
          )}
          {kind === "hour" && !byHour && (
            <label class="dash-zone-switch" id="zone-switch-label">
              <input
                type="checkbox"
                class="switch"
                id="zone-switch"
                checked={zone === "utc"}
                onChange={(event) => actions.selectZone(event.currentTarget.checked ? "utc" : "local")}
              />{" "}
              Hours in UTC
            </label>
          )}
          {kind !== "minute" && (
            <ChartInfo>
              {(multiDayRange || durationNote) && (
                <p class="chart-foot" id="chart-foot">
                  {multiDayRange && (
                    <span id="visitors-note" data-visitors-note>
                      {VISITORS_NOTE}
                    </span>
                  )}
                  {durationNote && <span data-duration-note>{durationNote}</span>}
                </p>
              )}
              <p class="chart-foot" data-metric-notes>
                <span>{DURATION_RULE}</span>
                <span>{BOUNCE_RULE}</span>
              </p>
              <div id="zone" class="dash-zone">
                <p class="dash-zone-note" id="zone-note">
                  {zoneNote({ kind, zone }, siteZone)}
                </p>
                {older && (
                  <p class="dash-zone-note" id="zone-note-older">
                    {older}
                  </p>
                )}
              </div>
              {zoomable && !byHour && <p class="plot-drag-hint">Drag across days to zoom</p>}
            </ChartInfo>
          )}
        </div>
      </div>
    </section>
  );
}

// The fine print of the chart, behind a button. It stays in the page while closed, so that a tile can point at a note.
function ChartInfo({ children }: { children: ComponentChildren }) {
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pop.current;
    if (!el) return;
    const onToggle = (e: Event) => {
      if ((e as ToggleEvent).newState === "open" && button.current) placeMenu(button.current, el);
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);
  return (
    <>
      <button
        type="button"
        ref={button}
        class="info-btn"
        aria-label="About these numbers"
        title="About these numbers"
        popovertarget="chart-info"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="6.25" />
          <path d="M8 7.25v4M8 4.75v.01" />
        </svg>
      </button>
      <div id="chart-info" ref={pop} class="pick-menu info-pop" popover="auto">
        {children}
      </div>
    </>
  );
}

function ViewPicker({
  byHour,
  filtered,
  onPick,
}: {
  byHour: boolean;
  filtered: boolean;
  onPick: (view: ChartView) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not a form fieldset
    <div class="seg view-seg" id="chart-view" role="group" aria-label="Chart view">
      <button type="button" aria-pressed={!byHour} onClick={() => onPick("time")}>
        Over time
      </button>
      <button
        type="button"
        aria-pressed={byHour}
        disabled={filtered}
        title={filtered ? "Not with a filter" : undefined}
        onClick={() => onPick("hours")}
      >
        By hour
      </button>
    </div>
  );
}

function AxisFrame() {
  return (
    <div class="plot-axis" aria-hidden="true">
      <div class="plot-axis-track" />
    </div>
  );
}

// The overview panel before the first report: the same blocks with the same sizes. The labels, the view switch and
// the grid are real. The numbers wait.
export function OverviewFrame({ state }: { state: SiteState }) {
  const realtime = state.range === "realtime";
  const byHour = !realtime && state.view === "hours" && state.filters.length === 0;
  const lined = frameLine(realtime || state.compare.mode !== "off");
  return (
    <div class="panel overview dash-frame" aria-hidden="true">
      <div class="metric-row">
        {METRICS.map(({ id, unit }) => (
          <div key={id} class="metric-tile">
            <span class="metric-label">{unit}</span>
            <b class="metric-num">
              <span class="wait-block" />
            </b>
            {lined && <span class="metric-change" />}
          </div>
        ))}
      </div>
      <div class="overview-view">
        {realtime ? (
          <h2 class="dash-chart-title">{MINUTES_TITLE}</h2>
        ) : (
          <div class="seg view-seg">
            <button type="button" aria-pressed={!byHour} disabled>
              Over time
            </button>
            <button type="button" aria-pressed={byHour} disabled>
              By hour
            </button>
          </div>
        )}
      </div>
      {byHour ? (
        <div class="heat" />
      ) : (
        <>
          <div class="plot-chart">
            <div class="plot-grid" />
            <div class="plot-grid" />
            <div class="plot-grid plot-grid--zero" />
          </div>
          <AxisFrame />
        </>
      )}
      <div class="overview-foot">
        <span class="wait-block" />
      </div>
    </div>
  );
}

function ReportChart({
  Chart,
  state,
  actions,
  stats,
  kind,
  metric,
  multiDayRange,
  duration,
  durationNote,
  series,
  partial,
  previous,
  firstDay,
  since,
  comparable,
  viewPicker,
  heat,
}: {
  Chart: typeof import("./Chart.tsx").Chart | undefined;
  state: SiteState;
  actions: SiteActions;
  stats: SiteStats;
  kind: string;
  metric: string;
  multiDayRange: boolean;
  duration: DurationSummary;
  durationNote: string | undefined;
  series: readonly Bucket[];
  partial: number;
  previous: readonly Bucket[];
  firstDay: number | null;
  // "Data since Dec 16" when the chart starts at the first stored day, else empty.
  since: string;
  comparable: boolean;
  viewPicker: ComponentChildren;
  heat: ComponentChildren;
}) {
  const { setBucket } = useContext(ChartContext);
  const { baseline, loading: stale } = state;
  const [selected, setSelected] = useState<number | null>(null);
  const index = selected === null ? -1 : series.findIndex((b) => bucketKey(b) === selected);
  const bucket = index < 0 || series[index].future ? null : series[index];

  useLayoutEffect(() => {
    setBucket(bucket);
  }, [bucket, setBucket]);
  useLayoutEffect(() => () => setBucket(null), [setBucket]);

  const spikes = useMemo(
    () =>
      kind === "day" && state.filters.length === 0 && !state.recut
        ? findSpikes(
            baseline,
            series.flatMap(({ start }) => (start === undefined ? [] : [start])),
            metric,
          )
        : new Map<number, Spike>(),
    [baseline, series, kind, metric, state.filters.length, state.recut],
  );
  const scrubbedDay = kind === "day" ? bucket?.start : undefined;
  const top = useDayTop(scrubbedDay, actions.dayTop);
  const rangeTotal = useMemo(
    () => ({ ...stats.total, seconds: duration.seconds, durationSessions: duration.durationSessions }),
    [stats.total, duration.seconds, duration.durationSessions],
  );
  const currentTotal = state.current ? (state.current.total ?? null) : rangeTotal;
  const previousTotal = useMemo(() => {
    if (kind === "minute" || !state.previous?.total) return null;
    if ((kind !== "day" && kind !== "month") || state.previousRows?.kind !== "days") return state.previous.total;
    const prevDuration = durationTotals(state.previousRows.days, state.previousRows.durations);
    return {
      ...state.previous.total,
      seconds: prevDuration.seconds,
      durationSessions: prevDuration.durationSessions,
    };
  }, [kind, state.previous, state.previousRows]);
  const durationSelectable = kind === "day" || kind === "month";
  return (
    <>
      <MetricRow
        zoneName={state.siteZone.zone}
        count={rangeTotal}
        current={currentTotal}
        previous={previousTotal}
        compared={
          !comparable
            ? null
            : state.compare.mode === "previous"
              ? "the previous period"
              : state.compare.mode === "year"
                ? "last year"
                : (state.compared?.dates ?? null)
        }
        metric={metric}
        stale={stale}
        selectable={kind !== "minute"}
        durationSelectable={durationSelectable}
        multiDay={multiDayRange}
        durationNote={durationNote}
        onPick={actions.selectMetric}
      />
      <p id="spike" class="visually-hidden" aria-live="polite">
        {scrubbedDay !== undefined && (
          <DayText day={scrubbedDay} spike={spikes.get(scrubbedDay)} metric={metric} top={top} />
        )}
      </p>
      {/* The row above the chart is always there, so the chart has one place in each view. */}
      <div class="overview-view">
        {kind === "minute" && (
          <h2 id="chart-title" class="dash-chart-title">
            {MINUTES_TITLE}
          </h2>
        )}
        {since && !heat && (
          <p class="overview-since" id="data-since">
            {since}
          </p>
        )}
        {viewPicker}
      </div>
      {heat}
      {!heat && !Chart && <div class="plot-chart" aria-hidden="true" />}
      {!heat && Chart && (
        <Chart
          state={state}
          series={series}
          previous={previous}
          firstDay={firstDay}
          kind={kind}
          metric={metric}
          spikes={spikes}
          partial={partial}
          index={index < 0 ? null : index}
          dayTop={top}
          onScrub={(next) => setSelected(next === null ? null : (bucketKey(series[next]) ?? null))}
          onZoom={(from, to) => actions.selectCustomRange(from, to)}
        />
      )}
    </>
  );
}

function partialText(kind: string) {
  return kind === "month" ? "This month so far" : kind === "hour" ? "This hour so far" : "Today so far";
}

function ChartLegend({
  period,
  compared,
  partial,
  note,
  onBack,
}: {
  period: string;
  compared: string | null;
  partial: string | null;
  note: boolean;
  onBack?: () => void;
}) {
  if (!compared && !partial && !note && !onBack) return null;
  return (
    <p class="plot-legend" id="plot-legend">
      {/* The main line comes first. It has no entry when it would be the only one. */}
      {(compared || partial || note) && (
        <span class="plot-legend-item plot-legend-item--period">
          <i />
          {period}
        </span>
      )}
      {compared && (
        <span class="plot-legend-item">
          <i class="plot-legend--prev" />
          {compared}
        </span>
      )}
      {partial && (
        <span class="plot-legend-item plot-legend-item--partial">
          <i class="plot-legend--partial" />
          {partial}
        </span>
      )}
      {note && (
        <span class="plot-legend-item">
          <i class="plot-legend--note" />
          Note
        </span>
      )}
      {onBack && (
        <button type="button" class="plot-back" onClick={onBack}>
          Back to 30 days
        </button>
      )}
    </p>
  );
}

// The screen reader text of a scrubbed day: the spike, then the top source and page.
function DayText({
  day,
  spike,
  metric,
  top,
}: {
  day: number;
  spike: Spike | undefined;
  metric: string;
  top: DayTop | null | undefined;
}) {
  return (
    <>
      {spike && (
        <>
          Spike: {spike.median > 0 ? `${(spike.value / spike.median).toFixed(1)}× the usual` : "well above the usual"}{" "}
          {WEEKDAYS[weekdayOf(day)]} (median {formatMetric(spike.median, metric)} {unitOf(spike.median, metric)}).
          <br />
        </>
      )}
      {top === undefined ? (
        "Loading the top source and page…"
      ) : top === null ? (
        "The top source and page could not be loaded."
      ) : (
        <>
          Top source: {top.source ?? "none"} · Top page: {top.page ?? "none"}
        </>
      )}
    </>
  );
}
