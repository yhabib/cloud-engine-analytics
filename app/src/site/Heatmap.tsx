import { useEffect, useMemo, useState } from "preact/hooks";
import { HEAT_STEPS, heatRows, heatSpan } from "../lib/heatmap.ts";
import type { HourRow, SiteTimeZone } from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import type { SiteActions } from "./types.ts";

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));

/** Visitors of the last 7 days, one row for each day and one column for each hour of the site zone. */
export function Heatmap({
  site,
  siteZone,
  load,
}: {
  site: string;
  siteZone: SiteTimeZone;
  load: SiteActions["hourly"];
}) {
  const today = siteToday(siteZone);
  // undefined: not loaded yet. null: the call failed.
  const [loaded, setLoaded] = useState<{ key: string; rows: HourRow[] | null }>();
  const key = `${site}|${siteZone.zone}|${today}`;
  useEffect(() => {
    let active = true;
    const { fromHour, toHour } = heatSpan(siteZone.offsets, today);
    load(fromHour, toHour).then((rows) => {
      if (active) setLoaded({ key, rows });
    });
    return () => {
      active = false;
    };
  }, [key, siteZone.offsets, today, load]);
  const rows = loaded?.key === key ? loaded.rows : undefined;
  const grid = useMemo(
    () => heatRows(rows ?? [], siteZone.offsets, today, Date.now()),
    [rows, siteZone.offsets, today],
  );

  if (rows === null) {
    return (
      <p class="heat heat-error" id="heat" role="status">
        The hours could not be loaded.
      </p>
    );
  }
  return (
    <div class={rows === undefined ? "heat is-stale" : "heat"} id="heat" aria-busy={rows === undefined}>
      <table class="heat-grid">
        <caption class="visually-hidden">Visitors for each hour of the last 7 days, in {siteZone.zone} time</caption>
        <thead>
          <tr>
            <td />
            {HOURS.map((hour, i) => (
              <th key={hour} scope="col">
                <span class={i % 3 === 0 ? undefined : "visually-hidden"}>{hour}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row) => (
            <tr key={row.day}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell) => (
                <td
                  key={cell.hour}
                  class={cell.future ? "heat-cell is-future" : `heat-cell heat-${cell.step}`}
                  title={cell.label}
                  aria-label={cell.label}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The key of the colour steps, for the foot of the panel. */
export function HeatScale() {
  return (
    <p class="heat-scale" id="heat-scale" aria-hidden="true">
      Fewer
      {Array.from({ length: HEAT_STEPS }, (_, step) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <i key={step} class={`heat-cell heat-${step}`} />
      ))}
      More
    </p>
  );
}
