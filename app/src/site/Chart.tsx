import type { TargetedKeyboardEvent } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  axisLabels,
  barPath,
  barText,
  brushRange,
  brushText,
  bucketKey,
  chartLabel,
  firstDataIndex,
  gridLines,
  noDataLabel,
  noteLabel,
  plotCoordinates,
  scaleTop,
  seriesValues,
} from "../lib/plot.ts";
import { type Bucket, formatMetric, indexFromX, isoOfDay, METRICS, noteHref, stepIndex } from "../lib/shared.ts";
import type { Spike } from "../lib/spikes.ts";
import type { SiteTimeZone } from "../lib/shared.ts";
import type { Zone } from "../lib/zone.ts";
import { ChartTip, type TipData } from "./ChartTip.tsx";
import { ChartContext } from "./scrub.ts";
import type { SiteState } from "./types.ts";

// The last input before a period change: a pointer grows the new bars, a key does not.
let lastInput: "pointer" | "key" = "key";
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", () => (lastInput = "pointer"), true);
  document.addEventListener("keydown", () => (lastInput = "key"), true);
}

export function Chart({
  state,
  series,
  previous,
  kind,
  metric,
  spikes,
  partial,
  index,
  dayTop,
  onScrub,
  onZoom,
}: {
  state: SiteState;
  series: readonly Bucket[];
  previous: readonly Bucket[];
  kind: string;
  metric: string;
  spikes: ReadonlyMap<number, Spike>;
  partial: number;
  index: number | null;
  dayTop: TipData["top"];
  onScrub: (index: number | null) => void;
  onZoom: (from: number, to: number) => void;
}) {
  const { controls } = useContext(ChartContext);
  const plot = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [announce, setAnnounce] = useState(false);
  const tip = useRef<HTMLDivElement | null>(null);
  const touch = useRef(false);
  const [brush, setBrush] = useState<ReturnType<typeof brushRange>>(null);
  const drag = useRef<{ start: number; pointerId: number; target: HTMLDivElement } | null>(null);
  const [grow, setGrow] = useState(() => lastInput === "pointer");
  const { range, zone, loading: stale } = state;

  useEffect(() => {
    if (!grow) return;
    const timer = setTimeout(() => setGrow(false), 700);
    return () => clearTimeout(timer);
  }, [grow]);

  useLayoutEffect(() => {
    const svg = plot.current;
    if (!svg) return;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const values = useMemo(() => seriesValues(series, metric), [series, metric]);
  const previousValues = useMemo(
    () => seriesValues(previous.slice(0, series.length), metric),
    [previous, series.length, metric],
  );
  const top = scaleTop([...values, ...previousValues], metric);
  const compared = previousValues.length > 0;
  const { points, previousBars, slot } = useMemo(
    () => plotCoordinates(values, top, size, previousValues),
    [values, top, size, previousValues],
  );
  const bucket = index === null ? null : series[index];
  const unit = METRICS.find(({ id }) => id === metric)?.unit ?? METRICS[0].unit;
  const label = chartLabel(unit.charAt(0).toUpperCase() + unit.slice(1), range, kind, zone, state.siteZone);
  const spikeLabel = spikes.size ? " Marked bars are well above the usual for their weekday." : "";
  const previousLabel = compared ? " The lighter bars on the left show the previous period." : "";
  const zoomable = kind === "day" && series.length > 2;
  const readout = brush ? brushText(brush) : null;
  // The first stored day of the site. With a filter, a day with no row is not a day with no data.
  const firstDay = useMemo(() => {
    if (kind !== "day" || state.filters.length > 0 || state.recut || !state.baseline) return null;
    const days = state.baseline.filter((d) => d.views > 0 || d.visitors > 0).map((d) => d.day);
    return days.length ? Math.min(...days) : null;
  }, [kind, state.filters.length, state.recut, state.baseline]);
  const empty = firstDataIndex(series, firstDay);
  const emptyLabel = empty > 0 && firstDay !== null ? noDataLabel(firstDay) : "";

  const shown = !brush && bucket && !bucket.future ? bucket : null;
  const note = kind === "day" ? state.notes.find((n) => n.day === shown?.start)?.text : undefined;

  // Snap the tip beside the slot, or above the plot when a finger or a narrow plot would cover it.
  useLayoutEffect(() => {
    const el = tip.current;
    const svg = plot.current;
    const host = el?.parentElement;
    const first = brush?.first ?? index;
    if (!el || !svg || !host || first === null) return;
    const inset = svg.getBoundingClientRect().left - host.getBoundingClientRect().left;
    const x = inset + slot * first;
    const tw = el.offsetWidth;
    let tx: number;
    let ty = -6;
    if (brush || touch.current || size.width < 500) {
      const left = brush ? x : x + (slot - tw) / 2;
      tx = Math.max(inset, Math.min(inset + size.width - tw, left));
      ty = brush ? -8 : -el.offsetHeight - 6;
    } else {
      const right = x + slot + 10;
      tx = right + tw <= inset + size.width ? right : x - 10 - tw;
    }
    el.style.transform = `translate(${Math.round(tx)}px, ${Math.round(ty)}px)`;
  });

  function scrub(next: number | null, speak = false) {
    if (stale || document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
    setAnnounce(speak);
    onScrub(next);
  }

  function step(delta: number) {
    scrub(stepIndex(index, delta, series.length), true);
  }

  function endDrag(pointerId = drag.current?.pointerId) {
    const active = drag.current;
    if (!active || active.pointerId !== pointerId) return false;
    drag.current = null;
    setBrush(null);
    if (active.target.hasPointerCapture(pointerId)) active.target.releasePointerCapture(pointerId);
    return true;
  }

  function reset() {
    endDrag();
    scrub(null);
  }

  function day(): number | null {
    return kind === "day" && bucket && !bucket.future && bucket.start !== undefined ? bucket.start : null;
  }

  useLayoutEffect(() => {
    const handle = { step, reset, day };
    controls.current = handle;
    return () => {
      if (controls.current === handle) controls.current = null;
    };
  });

  function atX(x: number) {
    const bounds = plot.current?.getBoundingClientRect();
    return bounds ? indexFromX(x, bounds.left, bounds.width, 0, series.length) : null;
  }

  function onKeyDown(event: TargetedKeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft") step(-1);
    else if (event.key === "ArrowRight") step(1);
    else if (event.key === "Escape") reset();
    else return;
    event.preventDefault();
  }

  const className = `dash-plot plot-chart${grow ? " plot-chart--grow" : ""}${stale ? " is-stale" : ""}`;
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the chart is a scrub surface shared by pointer and keyboard users */}
      <div
        id="plot"
        class={className}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the plot needs focus for the arrow keys
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerMove={(event) => {
          const next = atX(event.clientX);
          const active = drag.current;
          if (active) {
            if (event.pointerId !== active.pointerId) return;
            const selection = stale || next === null ? null : brushRange(active.start, next, series);
            setBrush(selection);
            scrub(selection ? null : next);
            return;
          }
          touch.current = event.pointerType === "touch";
          if (event.pointerType !== "touch" && !isNoteTarget(event.target)) scrub(next);
        }}
        onPointerDown={(event) => {
          if (drag.current || isNoteTarget(event.target)) return;
          touch.current = event.pointerType === "touch";
          const next = atX(event.clientX);
          scrub(event.pointerType === "touch" && index === next ? null : next);
          if (!zoomable || stale || next === null || event.button !== 0) return;
          if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
          const { currentTarget: target, pointerId } = event;
          target.setPointerCapture(pointerId);
          drag.current = { start: next, pointerId, target };
        }}
        onPointerUp={(event) => {
          if (endDrag(event.pointerId) && brush && !stale) onZoom(brush.from, brush.to);
        }}
        onPointerCancel={(event) => endDrag(event.pointerId)}
        onPointerLeave={(event) => {
          if (!drag.current && event.pointerType !== "touch") scrub(null);
        }}
        onBlur={(event) => {
          if (event.target === event.currentTarget) reset();
        }}
      >
        {gridLines(top, metric).map(({ at, label }) => (
          <div class="plot-grid" style={{ top: `${at}%` }} key={at}>
            {label && <span class="plot-grid-label">{label}</span>}
          </div>
        ))}
        <div class="plot-grid plot-grid--zero" style={{ top: "100%" }}>
          <span class="plot-grid-label">{formatMetric(0, metric)}</span>
        </div>
        <svg
          ref={plot}
          class="plot-bars"
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-label={`${label}${spikeLabel}${previousLabel}${emptyLabel && ` ${emptyLabel}.`}${zoomable ? " Drag to zoom." : ""}`}
        >
          {empty > 0 && <rect class="plot-void" x={0} y={0} width={slot * empty} height={size.height} rx={4} />}
          {brush ? (
            <rect
              class="plot-brush"
              x={slot * brush.first}
              y={0}
              width={slot * brush.days}
              height={size.height}
              rx={4}
            />
          ) : shown && index !== null ? (
            <rect class="plot-band" x={slot * index} y={0} width={slot} height={size.height} rx={4} />
          ) : null}
          <title>{label}</title>
          {points.map((point, i) => {
            const start = series[i].start;
            const prev = previousBars[i];
            if (!point || (point.bar.height === 0 && !prev?.height)) return null;
            const delay = { "animation-delay": `${Math.min(i * 6, 180)}ms` };
            const radius = 3;
            const bar =
              i === index ? "plot-bar plot-bar--on" : i === partial ? "plot-bar plot-bar--partial" : "plot-bar";
            return (
              <g key={bucketKey(series[i]) ?? i}>
                {prev && prev.height > 0 && (
                  <path class="plot-bar plot-bar--prev" d={barPath(prev, radius)} style={delay} />
                )}
                {point.bar.height > 0 && <path class={bar} d={barPath(point.bar, radius)} style={delay} />}
                {start !== undefined && spikes.has(start) && point.bar.height > 0 && (
                  <circle class="plot-bar--spike" cx={point.x} cy={point.bar.y - 6} r={3.5} />
                )}
              </g>
            );
          })}
        </svg>
        {/* The label shows only when the block has room for it. */}
        {emptyLabel && slot * empty >= 130 && (
          <span class="plot-void-label" style={{ width: `${slot * empty}px` }}>
            {emptyLabel}
          </span>
        )}
        {kind === "day" && <ChartNotes state={state} series={series} />}
        {readout ? (
          <div class="plot-tip plot-tip--brush" ref={tip}>
            <div class="plot-tip-date">{readout.dates}</div>
            <div class="plot-tip-val">
              <b>{readout.value}</b>
              <span>{readout.unit}</span>
            </div>
            <div class="plot-tip-row">Release to zoom</div>
          </div>
        ) : (
          shown && (
            <ChartTip
              data={{
                bucket: shown,
                previous: compared ? previous[index as number] : undefined,
                partial: index === partial,
                note,
                top: dayTop,
              }}
              kind={kind}
              metric={metric}
              zone={zone}
              site={state.siteZone}
              tipRef={(el) => {
                tip.current = el;
              }}
            />
          )
        )}
      </div>
      <p class="visually-hidden" aria-live="polite">
        {announce && bucket ? barText(bucket, metric, range, kind, zone, state.siteZone) : ""}
      </p>
    </>
  );
}

function isNoteTarget(target: EventTarget | null) {
  return target instanceof Element && !!target.closest(".plot-notes");
}

export function ChartAxis({
  series,
  range,
  kind,
  zone,
  site,
  stale,
}: {
  series: readonly Bucket[];
  range: string;
  kind: string;
  zone: Zone;
  site: SiteTimeZone;
  stale: boolean;
}) {
  return (
    <div id="axis" class={stale ? "dash-axis plot-axis is-stale" : "dash-axis plot-axis"}>
      <div class="plot-axis-track">
        {axisLabels(series, range, { kind, zone, site }).map(
          ({ text, end }, index) =>
            text && (
              <span
                key={index}
                class={end ? "plot-axis-label plot-axis-label--end" : "plot-axis-label"}
                style={{ left: end ? undefined : `${(index / series.length) * 100}%` }}
              >
                {text}
              </span>
            ),
        )}
      </div>
    </div>
  );
}

type OpenNote = { day: number; mode: "hover" | "focus" | "click" };

function ChartNotes({ state, series }: { state: SiteState; series: readonly Bucket[] }) {
  const layer = useRef<HTMLDivElement>(null);
  const [open, setOpenState] = useState<OpenNote | null>(null);
  // The same value as `open`, set at once: a key can come before the next render.
  const openNow = useRef<OpenNote | null>(null);
  const setOpen = (next: OpenNote | null) => {
    openNow.current = next;
    setOpenState(next);
  };
  const markers = state.notes.flatMap((note) => {
    const index = series.findIndex((b) => b.start === note.day);
    return index < 0 ? [] : [{ note, index }];
  });

  // The listeners stay for the life of the layer. A listener that starts only after the popover shows
  // misses an Escape that comes before the next frame, and the popover then stays open.
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (openNow.current && !isNoteTarget(event.target)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !openNow.current) return;
      const root = layer.current;
      if (root?.contains(document.activeElement)) {
        event.preventDefault();
        root.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      }
      close();
    }
    function close() {
      openNow.current = null;
      setOpenState(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, []);

  return (
    <div class="plot-notes" ref={layer}>
      {markers.map(({ note, index }) => {
        const isOpen = open?.day === note.day;
        const show = (mode: "hover" | "focus") => {
          if (!(isOpen && open.mode === "click")) setOpen({ day: note.day, mode });
        };
        const id = `plot-note-${note.day}`;
        return (
          <div
            class="plot-note-anchor"
            key={note.day}
            style={{ left: `${((index + 0.5) / series.length) * 100}%` }}
            onPointerLeave={() => {
              if (isOpen && open.mode === "hover") setOpen(null);
            }}
            onFocusOut={(event) => {
              if (isOpen && open.mode === "focus" && !event.currentTarget.contains(event.relatedTarget as Node | null))
                setOpen(null);
            }}
          >
            <button
              class="plot-note"
              type="button"
              data-note-day={note.day}
              aria-label={noteLabel(note.day, note.text)}
              aria-expanded={isOpen}
              aria-controls={isOpen ? id : undefined}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") show("hover");
              }}
              onFocus={() => show("focus")}
              onClick={() => setOpen(isOpen && open.mode === "click" ? null : { day: note.day, mode: "click" })}
            />
            {isOpen && (
              // biome-ignore lint/a11y/useSemanticElements: the note groups prose and a link
              <div
                id={id}
                class={index >= series.length / 2 ? "plot-note-pop plot-note-pop--left" : "plot-note-pop"}
                role="group"
                aria-label="Note"
              >
                <p class="plot-note-date">{isoOfDay(note.day)}</p>
                <p class="plot-note-text">{note.text}</p>
                <a
                  class="plot-note-link"
                  href={noteHref(state.site, note.day, { canister: state.canister ?? undefined })}
                >
                  Show 7 days before and after
                </a>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
