import { goalRows, rateText, revenueCell } from "../lib/conversions.ts";
import { FILTER_DAYS_NOTICE, FILTER_PARTIAL_NOTICE } from "../lib/filters.ts";
import { grouped } from "../lib/ledger.ts";
import { goalsLink } from "../lib/links.ts";
import { type Filter, isoOfDay } from "../lib/shared.ts";
import { type BarItem, BarList } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteState } from "./types.ts";

// The goals of a site: visitors who converted, conversions and conversion rate.
export function Goals(props: { state: SiteState; onFilter?: (filter: Filter) => void }) {
  const { state, onFilter } = props;
  if (state.range === "realtime") return null;

  const { goals } = state;
  if (goals.status === "loading" || goals.status === "idle") {
    return (
      <section class="ledger-goals ledger-goals--empty" aria-labelledby="goals-heading">
        <h2 class="ledger-title" id="goals-heading">
          Goals
        </h2>
        <p class="ledger-line">Loading…</p>
      </section>
    );
  }

  if (goals.status === "error") {
    return (
      <section class="ledger-goals ledger-goals--empty" aria-labelledby="goals-heading">
        <h2 class="ledger-title" id="goals-heading">
          Goals
        </h2>
        <p class="ledger-line" role="alert">
          {goals.error}
        </p>
      </section>
    );
  }

  const data = goals.data;
  const rows = data ? goalRows(data) : [];
  if (!data || rows.length === 0) {
    return (
      <section class="ledger-goals ledger-goals--empty" aria-labelledby="goals-heading">
        <h2 class="ledger-title" id="goals-heading">
          Goals
        </h2>
        {state.owner ? (
          <p class="ledger-line">
            No goals yet. <a href={goalsLink(state.site, state.canister)}>Add a goal</a>
          </p>
        ) : (
          <p class="ledger-line">This site has no goals yet.</p>
        )}
      </section>
    );
  }

  const panelFrom = goals.from ?? state.from ?? state.stats?.from ?? 0;
  const panelTo = state.to ?? state.stats?.to ?? 0;
  const clipped =
    data.firstDay === null ||
    (state.from !== null && data.firstDay > state.from) ||
    state.range === "12m" ||
    Boolean(state.filterInfo?.clipped);

  const items: BarItem[] = rows.map((row) => {
    const after = `${grouped(row.conversions)} conversions`;
    return {
      id: row.name,
      label: <span>{row.name}</span>,
      filter: keyFilter("goal", row.name),
      name: row.name,
      after: <span class="ledger-of">{after}</span>,
      value: row.visitors,
      rate: rateText(row.rate),
      second: revenueCell(row),
    };
  });

  return (
    <section class="ledger-goals" aria-labelledby="goals-heading">
      <div class="ledger-head">
        <h2 class="ledger-title" id="goals-heading">
          Goals
        </h2>
        <span class="ledger-of">percent of visitors who converted</span>
      </div>
      <BarList
        items={items}
        limit={items.length}
        shared={false}
        rates
        columns={{
          name: "Goal",
          value: "Visitors",
          rate: "Rate",
          second: "Revenue",
        }}
        onFilter={onFilter}
      />
      <Details
        title="Goals"
        dimension="goals"
        nameLabel="Goal"
        valueLabel="Visitors"
        rows={rows.map((r) => ({ name: r.name, value: r.visitors }))}
        shared={false}
        site={state.site}
        from={panelFrom}
        to={panelTo}
      />
      {clipped ? (
        <p class="ledger-note">
          {goals.from !== null ? `From ${isoOfDay(goals.from)}. ` : ""}
          {FILTER_DAYS_NOTICE}
        </p>
      ) : null}
      {data.partial ? <p class="ledger-note">{FILTER_PARTIAL_NOTICE}</p> : null}
    </section>
  );
}
