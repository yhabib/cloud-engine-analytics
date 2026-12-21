import { type Mover, MOVER_DIMENSIONS, movers, signed } from "../lib/movers.ts";
import type { Filter } from "../lib/shared.ts";
import { Details } from "./Details.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteState, SiteStats } from "./types.ts";

// The largest movers shown in the strip. The style hides the last two on a narrow screen.
const SHOWN = 4;

// The strip under the overview: the rows that moved most against the compared period. It reads only what the page has loaded.
export function Movers(props: { state: SiteState; stats: SiteStats; onFilter?: (filter: Filter) => void }) {
  const { state, stats, onFilter } = props;
  const { previous } = state;
  if (state.range === "realtime" || state.compare.mode === "off") return null;
  // Hour ranges have only totals for the period before, and a period with no visitors explains nothing.
  // The strip stays and says so: the page under it keeps its place.
  const known = state.previousRows?.kind === "days" && !!previous && Number(previous.total?.visitors) > 0;
  const all = known && previous ? movers(stats, previous) : [];
  // The period before was read by day, and it has no visitors. A failed read or a comparison by hour is not "no data".
  const empty = state.previousRows?.kind === "days" && !state.previousUnread && !known;

  const title = (m: Mover) =>
    `${MOVER_DIMENSIONS[m.dimension]} ${m.label}: ${m.current.toLocaleString("en-US")} visitors, ${m.previous.toLocaleString("en-US")} before${onFilter ? ". Show only this" : ""}`;
  return (
    <section class="panel movers" aria-labelledby="movers-title">
      <h2 class="movers-title" id="movers-title">
        What changed
      </h2>
      {all.length === 0 && (
        <p class="movers-none">
          {known
            ? "Nothing changed much against the period before."
            : empty
              ? "No data in the period before."
              : "The rows of the period before are not available."}
        </p>
      )}
      <ul class="movers-list">
        {all.slice(0, SHOWN).map((m) => {
          const body = (
            <>
              <span class={m.delta > 0 ? "mover-delta mover-delta--up" : "mover-delta mover-delta--down"}>
                <span aria-hidden="true">{m.delta > 0 ? "▲" : "▼"}</span> {signed(m.delta)}
              </span>
              <span class="mover-kind">{MOVER_DIMENSIONS[m.dimension]}</span>
              <span class={m.dimension === "path" ? "mover-label mover-label--path" : "mover-label"}>{m.label}</span>
            </>
          );
          return (
            <li key={`${m.dimension}:${m.key}`}>
              {onFilter ? (
                <button
                  type="button"
                  class="mover"
                  title={title(m)}
                  onClick={() => onFilter(keyFilter(m.dimension, m.key))}
                >
                  {body}
                </button>
              ) : (
                <span class="mover" title={title(m)}>
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <Details
        title="What changed"
        label="All"
        dimension="changes"
        lead={{ label: "Dimension", text: (row) => MOVER_DIMENSIONS[row.dimension] }}
        nameLabel="Name"
        valueLabel="Now"
        rows={all.map((m) => ({
          name: m.label,
          value: m.current,
          dimension: m.dimension,
          previous: m.previous,
          delta: m.delta,
        }))}
        extraColumns={[
          { label: "Before", text: (row) => row.previous.toLocaleString("en-US"), csv: (row) => row.previous },
          { label: "Change", text: (row) => signed(row.delta), csv: (row) => row.delta },
        ]}
        shared={false}
        site={stats.site}
        from={stats.from}
        to={stats.to}
      />
    </section>
  );
}
