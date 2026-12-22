import { useContext, useRef, useState } from "preact/hooks";
import type { CountryRow } from "../lib/countries.ts";
import { fillShare, readoutText } from "../lib/map.ts";
import { SHAPES, VIEWBOX } from "../lib/world.ts";
import { ActiveFilters, sameKeys } from "./BarList.tsx";
import type { Filter } from "../lib/shared.ts";
import type { WorldMapProps } from "./LazyWorldMap.tsx";

const LABEL = "Map of visitors by country. The list beside it holds the same numbers.";
const CODES = Object.keys(SHAPES);

let regionNames: Intl.DisplayNames | undefined;
function regionName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}

type Tip = { name: string; visitors: number; x: number; y: number };

// The hand-made SVG world map: countries filled by visitors, a tooltip on hover and focus, a legend, a click that filters.
export function WorldMap(props: WorldMapProps) {
  const { onFilter, filterOf } = props;
  const active = useContext(ActiveFilters);
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const tipEl = useRef<HTMLDivElement>(null);
  const rows = new Map<string, CountryRow>();
  for (const p of props.places) if (p.key) rows.set(p.key, p);
  const count = (code: string) => rows.get(code)?.visitors || 0;
  const filled = CODES.filter((code) => count(code) > 0);
  const empty = CODES.filter((code) => count(code) <= 0);
  const counts = filled.map(count);
  const max = Math.max(0, ...counts);
  const min = Math.min(...counts);
  const total = counts.reduce((a, v) => a + v, 0);
  const same = (g: Filter) => (f: Filter) => f.dimension === g.dimension && sameKeys(f.keys, g.keys);

  // At the pointer (12 px right, above it) or, with no pointer, at the country's box. Clamped inside the map.
  const place = (name: string, visitors: number, at: { x: number; y: number }) => {
    const r = box.current?.getBoundingClientRect();
    const w = tipEl.current?.offsetWidth ?? 0;
    const h = tipEl.current?.offsetHeight ?? 0;
    if (!r) return;
    const x = Math.min(Math.max(0, r.width - w), Math.max(0, at.x - r.left + 12));
    const y = Math.min(Math.max(0, r.height - h), Math.max(0, at.y - r.top - h - 8));
    setTip({ name, visitors, x, y });
  };
  const share = tip && tip.visitors > 0 ? `, ${Math.round((100 * tip.visitors) / total)}%` : "";

  const country = (code: string) => {
    const row = rows.get(code);
    const visitors = row && row.visitors > 0 ? row.visitors : 0;
    const name = visitors > 0 && row ? row.name || code : regionName(code);
    const label = readoutText(name, visitors);
    const filter = visitors > 0 && onFilter ? filterOf?.(code) : undefined;
    const pressed = !!filter && active.filters.some(same(filter));
    const toggle = () => {
      if (!filter) return;
      if (pressed) active.onRemove?.(filter.dimension);
      else onFilter?.(filter);
    };
    const cls = `map-country${visitors > 0 ? " map-country--on" : ""}${filter ? " map-country--pick" : ""}${pressed ? " map-country--pressed" : ""}`;
    const move = (e: PointerEvent) => place(name, visitors, { x: e.clientX, y: e.clientY });
    if (visitors <= 0) {
      return <path key={code} class={cls} data-code={code} d={SHAPES[code]} onPointerMove={move} />;
    }
    return (
      // biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: a focusable country is read as an image with its readout
      <path
        key={code}
        class={cls}
        style={`--map-share:${fillShare(visitors, max)}%`}
        tabIndex={0}
        role="img"
        aria-label={label}
        data-code={code}
        d={SHAPES[code]}
        onPointerMove={move}
        onFocus={(e) => {
          const b = (e.currentTarget as SVGPathElement).getBoundingClientRect();
          place(name, visitors, { x: b.left + b.width / 2 - 12, y: b.top });
        }}
        onBlur={() => setTip(null)}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
      />
    );
  };

  return (
    <>
      <div class="map" ref={box}>
        {/* biome-ignore lint/a11y/useSemanticElements: an SVG has no fieldset, the group names the map */}
        <svg class="map-svg" viewBox={VIEWBOX} role="group" aria-label={LABEL} onPointerLeave={() => setTip(null)}>
          {empty.map(country)}
          {filled.map(country)}
        </svg>
        <div
          class={`map-tip${tip ? " map-tip--show" : ""}`}
          ref={tipEl}
          aria-hidden="true"
          style={tip ? `left:${tip.x}px;top:${tip.y}px` : undefined}
        >
          {tip && (
            <>
              <b>{tip.name}</b> {readoutText("", tip.visitors).slice(2)}
              {share}
            </>
          )}
        </div>
        <p class="map-sr" aria-live="polite">
          {tip ? readoutText(tip.name, tip.visitors) + share : ""}
        </p>
      </div>
      {filled.length > 0 && (
        <div class="map-legend">
          <span>{min.toLocaleString("en-US")}</span>
          <i aria-hidden="true" />
          <span>{max.toLocaleString("en-US")} visitors</span>
          {onFilter && <span class="map-legend-hint">Click a country to filter</span>}
        </div>
      )}
    </>
  );
}
