import { createPortal } from "preact/compat";
import { useCallback, useContext, useEffect, useRef, useState } from "preact/hooks";
import { html, setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { mountMetricRow } from "../../dashboard/metric-row.js";
import { dateToDay, defaultNoteDay, renderNotePanel } from "../../dashboard/note-panel.js";
import { mountChart } from "../../dashboard/plot.js";
import { spikeNoteHtml } from "../../dashboard/spike-note.js";
import { chartMetric, kindOf, seriesOf } from "../lib/series.ts";
import { type Bucket, noteHref, todayDay } from "../lib/shared.ts";
import { findSpikes, SPIKE_METRICS, type Spike } from "../lib/spikes.ts";
import { zoneNote } from "../lib/zone.ts";
import { ChartContext } from "./scrub.ts";
import type { SiteActions, SiteState } from "./types.ts";

type Chart = ReturnType<typeof mountChart>;
type Row = ReturnType<typeof mountMetricRow>;

const CAPTION = "Page views per minute in the last 30 minutes, whatever metric is chosen above.";

// The metric row, the chart with its axis, the zone switch, the spike note and the notes.
// The legacy parts are mounted into refs and fed from the props.
export function ChartPanel(props: { state: SiteState; actions: SiteActions }) {
  const { state, actions } = props;
  const link = useContext(ChartContext);
  const { stats } = state;
  const stale = state.loading && stats !== null;

  const [metricsEl, setMetricsEl] = useState<HTMLElement | null>(null);
  const [plotEl, setPlotEl] = useState<HTMLElement | null>(null);
  const [axisEl, setAxisEl] = useState<HTMLElement | null>(null);
  const spikeEl = useRef<HTMLParagraphElement>(null);
  const row = useRef<Row | null>(null);
  const chart = useRef<Chart | null>(null);

  // What the legacy callbacks read, as of the last render.
  const live = useRef({ state, actions, link, stale });
  live.current = { state, actions, link, stale };
  const series = useRef<Bucket[]>([]);
  const spikes = useRef<Map<number, Spike>>(new Map());
  const scrubAt = useRef<number | null>(null);

  const showSpike = useCallback((i: number | null, metric: string) => {
    const el = spikeEl.current;
    if (!el) return;
    const bucket = i === null ? null : series.current[i];
    const info = bucket && !bucket.future ? spikes.current.get(bucket.start as number) : undefined;
    if (!bucket || !info || !live.current.state.stats) {
      setHtml(el, html``);
      return;
    }
    const day = bucket.start as number;
    const note = (top: { source: string | null; page: string | null } | null | undefined) =>
      spikeNoteHtml({ day, value: info.value, median: info.median, metric, top });
    setHtml(el, note(undefined));
    const site = live.current.state.site;
    void live.current.actions.dayTop(day).then((top) => {
      const at = scrubAt.current;
      const b = at === null ? null : series.current[at];
      if (live.current.state.site === site && b && b.start === day && spikes.current.has(day) && spikeEl.current) {
        setHtml(spikeEl.current, note(top));
      }
    });
  }, []);

  const onScrub = useCallback(
    (i: number | null) => {
      const { state: s, stale: frozen, link: l } = live.current;
      scrubAt.current = i;
      if (frozen || !s.stats || document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
      const bucket = i === null ? null : series.current[i];
      if (i !== null && !bucket) return;
      const shown = bucket && !bucket.future ? bucket : null;
      const metric = chartMetric(s, kindOf(s, todayDay()));
      // A minute bar leaves the metric row on the totals.
      row.current?.scrub(shown && shown.minute == null ? i : null);
      showSpike(shown ? i : null, metric);
      l.setBucket(shown);
    },
    [showSpike],
  );

  // Mount the legacy row and chart once their elements exist.
  useEffect(() => {
    if (!metricsEl) return;
    row.current = mountMetricRow(metricsEl, { onPick: (id: string) => live.current.actions.selectMetric(id) });
  }, [metricsEl]);
  useEffect(() => {
    if (!plotEl || !axisEl) return;
    const mounted: Chart = mountChart(plotEl, axisEl, { onScrub });
    chart.current = mounted;
    live.current.link.controls.current = { step: (d) => mounted.step(d), reset: () => mounted.scrub(null) };
    return () => {
      if (live.current.link.controls.current) live.current.link.controls.current = null;
    };
  }, [plotEl, axisEl, onScrub]);

  // The dimmed look of a report that is being replaced. The legacy parts own their class names, so it is set by hand.
  useEffect(() => {
    for (const el of [metricsEl, plotEl, axisEl]) el?.classList.toggle("is-stale", stale);
  }, [metricsEl, plotEl, axisEl, stale]);

  const kind = kindOf(state, todayDay());
  const metric = chartMetric(state, kind);

  // The row follows the report, the metric and the hours.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only these change what the row shows
  useEffect(() => {
    if (!row.current || !stats) return;
    const list = seriesOf(state, kind, todayDay(), Date.now());
    row.current.update({ total: stats.total, series: kind === "minute" ? [] : list, metric: state.metric });
  }, [metricsEl, stats, state.metric, kind, state.hours]);

  // The chart follows the series, the flags, the notes and the zone.
  const drawn = useRef<{ stats: unknown; metric: string; range: string } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the series follows these
  useEffect(() => {
    const c = chart.current;
    if (!c || !stats) return;
    const list = seriesOf(state, kind, todayDay(), Date.now());
    series.current = list;
    spikes.current = new Map();
    let flags: boolean[] | undefined;
    if (kind === "day" && Array.isArray(state.baseline) && (SPIKE_METRICS as readonly string[]).includes(metric)) {
      spikes.current = findSpikes(
        state.baseline,
        list.map((b) => b.start as number),
        metric,
      );
      if (spikes.current.size) flags = list.map((b) => spikes.current.has(b.start as number));
    }
    // A refresh of the same report keeps the bar that is read; update() clears it.
    const same =
      drawn.current?.stats === stats && drawn.current.metric === metric && drawn.current.range === state.range;
    const keep = same ? c.index() : null;
    drawn.current = { stats, metric, range: state.range };
    c.update(list, {
      metric,
      rangeId: state.range,
      kind: kind as string,
      zone: state.zone,
      ...(flags ? { spikes: flags } : {}),
      notes: state.notes,
      noteHref: (day: number) => noteHref(state.site, day, { canister: state.canister ?? undefined }),
    });
    if (keep !== null) c.scrub(keep);
    else showSpike(null, metric);
  }, [
    plotEl,
    axisEl,
    stats,
    state.hours,
    state.realtime,
    state.baseline,
    state.notes,
    state.range,
    state.zone,
    state.day,
    metric,
    kind,
  ]);

  const lower = link.lower;
  return (
    <>
      <div id="metrics" ref={setMetricsEl} hidden={!stats} />
      <p id="spike" class="dash-spike" aria-live="polite" ref={spikeEl} />
      <div style="display: contents">
        <div id="plot" class="dash-plot" ref={setPlotEl} hidden={!stats} />
      </div>
      {lower &&
        createPortal(
          <>
            <div class="dash-wrap">
              <div id="axis" class="dash-axis" ref={setAxisEl} hidden={!stats} />
              <div id="zone" class="dash-zone" hidden={!stats || kind === "minute"}>
                <label class="dash-zone-switch" id="zone-switch-label" hidden={kind !== "hour"}>
                  <input
                    type="checkbox"
                    class="switch"
                    id="zone-switch"
                    checked={state.zone === "utc"}
                    onChange={(e) => actions.selectZone((e.target as HTMLInputElement).checked ? "utc" : "local")}
                  />{" "}
                  Hours in UTC
                </label>
                <p class="dash-zone-note" id="zone-note">
                  {stats ? (zoneNote({ kind: kind ?? undefined, zone: state.zone }) ?? "") : ""}
                </p>
              </div>
              <p id="chart-caption" class="dash-caption" hidden={!stats || kind !== "minute"}>
                {CAPTION}
              </p>
            </div>
            <Notes state={state} actions={actions} />
          </>,
          lower,
        )}
    </>
  );
}

// The notes of the site: a form and a list, from the legacy panel. Only an owner sees it.
function Notes(props: { state: SiteState; actions: SiteActions }) {
  const { state, actions } = props;
  const el = useRef<HTMLElement>(null);
  const [tick, setTick] = useState(0);
  const draft = useRef<{ day: number | undefined; text: string; busy: boolean; error: string; focus: boolean }>({
    day: undefined,
    text: "",
    busy: false,
    error: "",
    focus: false,
  });
  const refresh = () => setTick((n) => n + 1);
  const shown = state.owner && !!state.site;

  // biome-ignore lint/correctness/useExhaustiveDependencies: tick redraws after the draft changed
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    if (!shown) {
      setHtml(node, html``);
      return;
    }
    const d = draft.current;
    const day = d.day ?? defaultNoteDay(state, todayDay());
    setHtml(
      node,
      renderNotePanel({
        notes: state.notes,
        day,
        text: d.text,
        error: d.error || state.noteError,
        busy: d.busy,
      } as never),
    );
    if (d.focus) {
      d.focus = false;
      node.querySelector<HTMLInputElement>('input[name="text"]')?.focus();
    }
  }, [shown, state.notes, state.noteError, state.range, state.day, tick]);

  const onInput = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.name === "text") draft.current.text = t.value;
    else if (t.name === "date") draft.current.day = dateToDay(t.value) ?? undefined;
  };

  const onSubmit = async (e: Event) => {
    const form = (e.target as Element).closest<HTMLFormElement>('form[data-form="note"]');
    if (!form) return;
    e.preventDefault();
    const d = draft.current;
    if (d.busy) return;
    const date = (form.elements.namedItem("date") as HTMLInputElement).value;
    const text = (form.elements.namedItem("text") as HTMLInputElement).value;
    const day = dateToDay(date);
    d.text = text;
    d.day = day ?? undefined;
    if (day === null) {
      d.error = "The date is not valid.";
      refresh();
      return;
    }
    d.error = "";
    d.busy = true;
    refresh();
    const result = await actions.saveNote(day, text);
    d.busy = false;
    if (!result?.error) d.text = "";
    refresh();
  };

  const onClick = async (e: Event) => {
    const target = e.target as Element;
    const edit = target.closest<HTMLElement>("[data-note-edit]");
    const del = target.closest<HTMLElement>("[data-note-delete]");
    if (edit) {
      const day = Number(edit.dataset.noteEdit);
      const note = state.notes.find((n) => n.day === day);
      if (!note) return;
      draft.current.day = day;
      draft.current.text = note.text;
      draft.current.focus = true; // the effect focuses the text field once the panel is drawn again
      refresh();
    } else if (del) {
      await actions.saveNote(Number(del.dataset.noteDelete), "");
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the events come from the form and buttons of the panel markup
    // biome-ignore lint/a11y/useKeyWithClickEvents: the buttons of the panel handle the keys
    <section
      id="notes"
      class="dash-wrap"
      ref={el}
      hidden={!shown}
      onInput={onInput}
      onSubmit={onSubmit}
      onClick={onClick}
    />
  );
}
