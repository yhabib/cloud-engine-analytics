import type { TargetedKeyboardEvent } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  axisLabels,
  barText,
  chartLabel,
  gridLines,
  noteLabel,
  plotCoordinates,
  scaleTop,
  seriesValues,
} from "../lib/plot.ts";
import { type Bucket, indexFromX, isoOfDay, METRICS, noteHref, stepIndex } from "../lib/shared.ts";
import type { Spike } from "../lib/spikes.ts";
import type { SiteTimeZone } from "../lib/shared.ts";
import type { Zone } from "../lib/zone.ts";
import { ChartContext } from "./scrub.ts";
import type { SiteState } from "./types.ts";

export function Chart({
  state,
  series,
  previous,
  kind,
  metric,
  spikes,
  index,
  onScrub,
}: {
  state: SiteState;
  series: readonly Bucket[];
  previous: readonly Bucket[];
  kind: string;
  metric: string;
  spikes: ReadonlyMap<number, Spike>;
  index: number | null;
  onScrub: (index: number | null) => void;
}) {
  const { controls } = useContext(ChartContext);
  const plot = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [announce, setAnnounce] = useState(false);
  const { range, zone, loading: stale } = state;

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
  const { points, line } = useMemo(() => plotCoordinates(values, top, size), [values, top, size]);
  const previousLine = useMemo(() => {
    if (previousValues.length === 0) return "";
    // Pad a shorter comparison with gaps so each point lines up with its current bar.
    const aligned = values.map((_, i) => previousValues[i] ?? null);
    return plotCoordinates(aligned, top, size).line;
  }, [previousValues, values, top, size]);
  const active = index === null ? null : points[index];
  const bucket = index === null ? null : series[index];
  const unit = METRICS.find(({ id }) => id === metric)?.unit ?? METRICS[0].unit;
  const label = chartLabel(unit.charAt(0).toUpperCase() + unit.slice(1), range, kind, zone, state.siteZone);
  const spikeLabel = spikes.size ? " Marked bars are well above the usual for their weekday." : "";
  const previousLabel = previousLine ? " A faint line shows the previous period." : "";
  const byMinute = kind === "minute";

  function scrub(next: number | null, speak = false) {
    if (stale || document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
    setAnnounce(speak);
    onScrub(next);
  }

  function step(delta: number) {
    scrub(stepIndex(index, delta, series.length), true);
  }

  useLayoutEffect(() => {
    const handle = { step, reset: () => scrub(null) };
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
    else if (event.key === "Escape") scrub(null);
    else return;
    event.preventDefault();
  }

  const className = `dash-plot plot-chart${index === null ? "" : " plot-chart--scrub"}${stale ? " is-stale" : ""}`;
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
          if (event.pointerType !== "touch" && !isNoteTarget(event.target)) scrub(atX(event.clientX));
        }}
        onPointerDown={(event) => {
          if (isNoteTarget(event.target)) return;
          const next = atX(event.clientX);
          scrub(event.pointerType === "touch" && index === next ? null : next);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") scrub(null);
        }}
        onBlur={(event) => {
          if (event.target === event.currentTarget) scrub(null);
        }}
      >
        {gridLines(top, metric).map(({ at, label }) => (
          <div class="plot-grid" style={{ top: `${at}%` }} key={at}>
            <span class="plot-grid-label">{label}</span>
          </div>
        ))}
        <svg
          ref={plot}
          class="plot-bars"
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-label={`${label}${spikeLabel}${previousLabel}`}
        >
          <title>{label}</title>
          {previousLine && <path class="plot-line plot-line--previous" d={previousLine} />}
          {byMinute ? (
            <>
              <path class="plot-line" d={line} />
              {active && <circle class="plot-bar--on" cx={active.x} cy={active.y} r={4} />}
            </>
          ) : (
            points.map((point, i) => {
              const start = series[i].start;
              if (!point || point.bar.height === 0) return null;
              return (
                <g key={series[i].hour ?? start ?? i}>
                  <rect class={i === index ? "plot-bar plot-bar--on" : "plot-bar"} {...point.bar} rx={2} />
                  {start !== undefined && spikes.has(start) && (
                    <circle class="plot-bar--spike" cx={point.x} cy={point.bar.y - 6} r={3} />
                  )}
                </g>
              );
            })
          )}
        </svg>
        {kind === "day" && <ChartNotes state={state} series={series} />}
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

function ChartNotes({ state, series }: { state: SiteState; series: readonly Bucket[] }) {
  const layer = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ day: number; mode: "hover" | "focus" | "click" } | null>(null);
  const markers = state.notes.flatMap((note) => {
    const index = series.findIndex((b) => b.start === note.day);
    return index < 0 ? [] : [{ note, index }];
  });

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!isNoteTarget(event.target)) setOpen(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      const root = layer.current;
      if (root?.contains(document.activeElement)) {
        event.preventDefault();
        root.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      }
      setOpen(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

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
