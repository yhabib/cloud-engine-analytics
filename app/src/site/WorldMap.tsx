import { useState } from "preact/hooks";
import type { CountryRow } from "../lib/countries.ts";
import { fillShare, readoutText } from "../lib/map.ts";
import { SHAPES, VIEWBOX } from "../lib/world.ts";

const LABEL = "Map of visitors by country. The Countries tab lists the same data.";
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

// The hand-made SVG world map: countries filled by visitors, with a readout on hover and focus.
export function WorldMap(props: { places: readonly CountryRow[] }) {
  const [readout, setReadout] = useState("");
  const rows = new Map<string, CountryRow>();
  for (const p of props.places) if (p.key) rows.set(p.key, p);
  let max = 0;
  for (const code of CODES) max = Math.max(max, rows.get(code)?.visitors || 0);
  return (
    <div class="map">
      {/* biome-ignore lint/a11y/useSemanticElements: an SVG has no fieldset, the group names the map */}
      <svg class="map-svg" viewBox={VIEWBOX} role="group" aria-label={LABEL} onPointerLeave={() => setReadout("")}>
        {CODES.map((code) => {
          const row = rows.get(code);
          const visitors = row && row.visitors > 0 ? row.visitors : 0;
          const name = visitors > 0 && row ? row.name || code : regionName(code);
          const text = readoutText(name, visitors);
          const show = () => setReadout(text);
          const clear = () => setReadout("");
          if (visitors > 0) {
            return (
              // biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: a focusable country is read as an image with its readout
              <path
                key={code}
                class="map-country map-country--on"
                style={`--map-share:${fillShare(visitors, max)}%`}
                tabIndex={0}
                role="img"
                aria-label={text}
                data-code={code}
                d={SHAPES[code]}
                onPointerOver={show}
                onFocus={show}
                onPointerOut={clear}
                onBlur={clear}
              >
                <title>{text}</title>
              </path>
            );
          }
          return (
            <path
              key={code}
              class="map-country"
              data-code={code}
              d={SHAPES[code]}
              onPointerOver={show}
              onPointerOut={clear}
            >
              <title>{text}</title>
            </path>
          );
        })}
      </svg>
      <p class="map-readout" aria-live="polite">
        {readout}
      </p>
    </div>
  );
}
