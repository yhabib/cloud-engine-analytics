import { Tabs } from "../components/Tabs.tsx";
import { type CountryRow, countries, flagOf } from "../lib/countries.ts";
import { type BarItem, BarList, Empty, SECOND_ROWS } from "./BarList.tsx";
import type { SiteStats } from "./types.ts";
import { WorldMap } from "./WorldMap.tsx";

const COUNTRIES_NOTE = "Approximate, from the time zone.";

function label(c: CountryRow) {
  return (
    <>
      {c.key ? (
        <i class="ledger-flag" aria-hidden="true">
          {flagOf(c.key)}
        </i>
      ) : null}
      <span>{c.name}</span>
    </>
  );
}

// The map and the list of countries, both from the time zones of the visitors.
export function Places(props: { stats: SiteStats }) {
  const rows = countries(props.stats.timeZones);
  const items: BarItem[] = rows
    .map((c) => ({ id: c.key || "unknown", label: label(c), value: Number(c.visitors) || 0 }))
    .sort((a, b) => b.value - a.value);
  const empty = items.length === 0;
  return (
    <Tabs
      title="Countries"
      name="countries"
      tabs={[
        {
          id: "map",
          title: "Map",
          class: "ledger-map",
          body: (
            <>
              <WorldMap places={rows} />
              {empty ? <Empty /> : null}
            </>
          ),
        },
        { id: "countries", title: "Countries", body: <BarList items={items} limit={SECOND_ROWS} /> },
      ]}
      after={empty ? null : <p class="ledger-note">{COUNTRIES_NOTE}</p>}
    />
  );
}
