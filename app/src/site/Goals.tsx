import { PanelError } from "../components/LoadError.tsx";
import { goalRows, rateText, revenueCell } from "../lib/conversions.ts";
import { FILTER_PARTIAL_NOTICE, rawDaysNote } from "../lib/filters.ts";
import { grouped } from "../lib/ledger.ts";
import { goalsLink } from "../lib/links.ts";
import type { Filter } from "../lib/shared.ts";
import { type BarItem, BarList, RuledRows } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteState } from "./types.ts";

// The goals of a site: visitors who converted, conversions and conversion rate.
export function Goals(props: { state: SiteState; onRetry: () => void; onFilter?: (filter: Filter) => void }) {
  const { state, onFilter } = props;
  if (state.range === "realtime") return null;

  const { goals } = state;
  if (goals.status === "loading" || goals.status === "idle") {
    return (
      <div class="ledger-goals">
        <RuledRows count={3} />
      </div>
    );
  }

  if (goals.status === "error") {
    return <PanelError text="The goals did not load." error={goals.error} onRetry={props.onRetry} />;
  }

  const data = goals.data;
  const rows = data ? goalRows(data) : [];
  if (!data || rows.length === 0) {
    return state.owner ? (
      <div class="panel-empty ledger-goals">
        <p>No goals yet.</p>
        <a class="button button--primary" href={goalsLink(state.site, state.canister)}>
          Add a goal
        </a>
      </div>
    ) : (
      <p class="panel-empty ledger-goals">This site has no goals yet.</p>
    );
  }

  const panelFrom = goals.from ?? state.from ?? state.stats?.from ?? 0;
  const panelTo = state.to ?? state.stats?.to ?? 0;
  const note = rawDaysNote("Goals", state, data.firstDay, goals.from);

  const items: BarItem[] = rows.map((row) => ({
    id: row.name,
    label: <span>{row.name}</span>,
    filter: keyFilter("goal", row.name),
    name: row.name,
    after: <span class="ledger-of">{grouped(row.conversions)} conversions</span>,
    value: row.visitors,
    rate: rateText(row.rate),
    second: revenueCell(row),
  }));

  return (
    <div class="ledger-goals">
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
        label="Details"
        title="Goals"
        dimension="goals"
        nameLabel="Goal"
        valueLabel="Visitors"
        rows={rows.map((r) => ({ name: r.name, value: r.visitors, conversions: r.conversions }))}
        extraColumns={[
          {
            label: "Conversions",
            text: (r) => grouped(r.conversions),
            csv: (r) => r.conversions,
          },
        ]}
        shared={false}
        site={state.site}
        from={panelFrom}
        to={panelTo}
      />
      {note ? <p class="ledger-note">{note}</p> : null}
      <p class="ledger-note ledger-note--rate">Rate: the percent of visitors who converted.</p>
      {data.partial ? <p class="ledger-note">{FILTER_PARTIAL_NOTICE}</p> : null}
    </div>
  );
}
