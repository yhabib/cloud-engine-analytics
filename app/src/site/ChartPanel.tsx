import { type DurationSummary, durationTotals } from "@cloud-engine-analytics/shared/metrics.ts";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useMemo, useState } from "preact/hooks";
import { bucketKey, partialIndex } from "../lib/plot.ts";
import { chartMetric, kindOf, previousSeriesOf, seriesOf } from "../lib/series.ts";
import { type Bucket, formatMetric, RANGES, unitOf } from "../lib/shared.ts";
import { type DayTop, findSpikes, type Spike, weekdayOf } from "../lib/spikes.ts";
import { siteToday } from "../lib/site-zone.ts";
import { olderDaysNote, zoneNote } from "../lib/zone.ts";
import { useDayTop } from "./ChartTip.tsx";
import { MetricRow, VISITORS_NOTE } from "./MetricRow.tsx";
import { Notes } from "./Notes.tsx";
import { ChartContext } from "./scrub.ts";
import type { SiteActions, SiteState, SiteStats } from "./types.ts";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86400000;
const durationDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function ChartPanel({ state, actions }: { state: SiteState; actions: SiteActions }) {
  const { lower } = useContext(ChartContext);
  const [showPrevious, setShowPrevious] = useState(false);
  const [chart, setChart] = useState<typeof import("./Chart.tsx")>();
  const { Chart, ChartAxis } = chart ?? {};
  // Fetch the plot code while the dashboard loads the report.
  useEffect(() => {
    let active = true;
    import("./Chart.tsx").then(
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
  const metric = chartMetric(state, kind);
  const multiDayRange = kind !== "minute" && from !== null && to !== null && to > from;
  const duration = useMemo(() => durationTotals(stats?.days, stats?.durations), [stats?.days, stats?.durations]);
  const durationNote =
    duration.hasUncounted && duration.firstDay !== null
      ? `Visit duration is counted from ${durationDateFormat.format(new Date(duration.firstDay * DAY_MS))}.`
      : undefined;
  const series = useMemo(
    () => seriesOf({ range, day, from, to, hours, realtime, stats, metric, siteZone }, kind, today, Date.now()),
    [range, day, from, to, hours, realtime, stats, metric, siteZone, kind, today],
  );
  const previous = useMemo(
    () => previousSeriesOf({ range, previousRows: state.previousRows, siteZone }, kind),
    [range, state.previousRows, siteZone, kind],
  );
  const partial = useMemo(() => (kind ? partialIndex(series, kind, today, Date.now()) : -1), [series, kind, today]);
  const hasNote = kind === "day" && state.notes.some((note) => series.some((b) => b.start === note.day));
  return (
    <>
      {stats && kind && (
        <ReportChart
          key={JSON.stringify([state.site, range, from, to, day, kind])}
          Chart={Chart}
          state={state}
          actions={actions}
          stats={stats}
          kind={kind}
          metric={metric}
          multiDayRange={multiDayRange}
          duration={duration}
          durationNote={durationNote}
          series={series}
          partial={partial}
          previous={showPrevious ? previous : []}
        />
      )}
      {lower &&
        createPortal(
          <>
            {stats && kind && (
              <div class="dash-wrap">
                {ChartAxis && (
                  <ChartAxis series={series} range={range} kind={kind} zone={zone} site={siteZone} stale={stale} />
                )}
                <ChartLegend
                  period={range === "custom" ? "This period" : (RANGES.find(({ id }) => id === range)?.label ?? "")}
                  compared={showPrevious && previous.length > 0}
                  partial={partial >= 0 ? partialText(kind) : null}
                  note={hasNote}
                  zoomable={kind === "day" && series.length > 2}
                  onBack={range === "custom" ? () => actions.selectRange("30d") : undefined}
                />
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
                {kind !== "minute" && (
                  <div id="zone" class="dash-zone">
                    {kind === "hour" && (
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
                    {previous.length > 0 && (
                      <label class="dash-zone-switch" id="previous-switch-label">
                        <input
                          type="checkbox"
                          class="switch"
                          id="previous-switch"
                          checked={showPrevious}
                          onChange={(event) => setShowPrevious(event.currentTarget.checked)}
                        />{" "}
                        Compare with previous period
                      </label>
                    )}
                    <p class="dash-zone-note" id="zone-note">
                      {zoneNote({ kind, zone }, state.siteZone)}
                    </p>
                    {!state.recut && olderDaysNote(state.siteZone, from) && (
                      <p class="dash-zone-note" id="zone-note-older">
                        {olderDaysNote(state.siteZone, from)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {state.owner && state.site && <Notes key={state.site} state={state} actions={actions} />}
          </>,
          lower,
        )}
    </>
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
  const multiDay = bucket ? kind === "month" : multiDayRange;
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
        count={kind === "minute" ? rangeTotal : (bucket ?? rangeTotal)}
        rangeCount={rangeTotal}
        current={currentTotal}
        previous={previousTotal}
        metric={metric}
        stale={stale}
        selectable={kind !== "minute"}
        durationSelectable={durationSelectable}
        multiDay={multiDay}
        holdChanges={!!bucket}
        durationNote={durationNote}
        onPick={actions.selectMetric}
      />
      <p id="spike" class="visually-hidden" aria-live="polite">
        {scrubbedDay !== undefined && (
          <DayText day={scrubbedDay} spike={spikes.get(scrubbedDay)} metric={metric} top={top} />
        )}
      </p>
      {kind === "minute" && (
        <h2 id="chart-title" class="dash-chart-title">
          Page views per minute, last 30 minutes
        </h2>
      )}
      {Chart && (
        <Chart
          state={state}
          series={series}
          previous={previous}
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
  zoomable,
  onBack,
}: {
  period: string;
  compared: boolean;
  partial: string | null;
  note: boolean;
  zoomable: boolean;
  onBack?: () => void;
}) {
  if (!compared && !partial && !note && !zoomable && !onBack) return null;
  return (
    <p class="plot-legend" id="plot-legend">
      {compared && (
        <span class="plot-legend-item">
          <i />
          {period}
        </span>
      )}
      {compared && (
        <span class="plot-legend-item">
          <i class="plot-legend--prev" />
          Period before
        </span>
      )}
      {partial && (
        <span class="plot-legend-item">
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
      {zoomable && <span class="plot-drag-hint">Drag across days to zoom</span>}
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
