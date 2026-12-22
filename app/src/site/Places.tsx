import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import { Tabs } from "../components/Tabs.tsx";
import { type CountryRow, countryPlaces, filterSource, flagOf } from "../lib/countries.ts";
import { languageName } from "../lib/languages.ts";
import { grouped, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter } from "../lib/shared.ts";
import { ActiveFilters, BarList, Empty, NARROW_ROWS, PANEL_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { LazyWorldMap } from "./LazyWorldMap.tsx";
import { countryFilter, keyFilter } from "./row-filters.ts";
import type { SiteStats } from "./types.ts";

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

export function Places(props: { stats: SiteStats; note?: ComponentChildren; onFilter?: (filter: Filter) => void }) {
  const { site, from, to, timeZones, languages } = props.stats;
  const { filters } = useContext(ActiveFilters);
  // Realtime has no filter (and no click on a row): its rows decide the source.
  const { source, places } = countryPlaces(props.stats, filterSource(props.onFilter ? filters : []));
  const countryRows = sortBy<CountryRow>(places, visitorsOf).map((c) => ({
    ...c,
    value: visitorsOf(c),
  }));
  // A visitor with no country is not a row: the line under the list counts the known ones.
  const countryItems = countryRows
    .filter((c) => c.key)
    .map((c) => ({
      id: c.key,
      label: label(c),
      value: c.value,
      filter: countryFilter(c.key, timeZones, source),
      name: c.name,
    }));
  const languageRows = sortBy<SiteStats["languages"][number]>(languages, visitorsOf).map((r) => ({
    key: r.key,
    name: languageName(r.key),
    value: visitorsOf(r),
  }));
  const languageItems = languageRows.map((r) => ({
    id: r.key,
    label: <span>{r.name}</span>,
    value: r.value,
    filter: keyFilter("language", r.key),
    name: r.name,
  }));
  const countryDetails = (
    <Details
      shown={NARROW_ROWS}
      shownWide={PANEL_ROWS}
      title="Countries"
      dimension="countries"
      nameLabel="Country"
      valueLabel="Visitors"
      rows={countryRows}
      note={props.note}
      site={site}
      from={from}
      to={to}
    />
  );
  // The gateway gives the country only for new hits, so older days have none. The line shows with the IP source,
  // which covers half of the visitors or more.
  const known = countryRows.reduce((sum, c) => sum + (c.key ? c.value : 0), 0);
  const visitors = Number(props.stats.total?.visitors) || 0;
  const partial = source === "ip" && known < visitors && (
    <p class="ledger-note" data-countries-known>
      Countries are known for {grouped(known)} of {grouped(visitors)} visitors.
    </p>
  );
  return (
    <Tabs
      title="Locations"
      name="locations"
      tabs={[
        {
          id: "countries",
          title: "Countries",
          body: (
            <>
              <BarList
                items={countryItems}
                limit={PANEL_ROWS}
                onFilter={props.onFilter}
                columns={{ name: "Country", value: "Visitors" }}
              />
              {partial}
            </>
          ),
          action: countryDetails,
        },
        {
          id: "map",
          title: "Map",
          body:
            countryRows.length === 0 ? (
              <Empty />
            ) : (
              <div class="ledger-map">
                <LazyWorldMap
                  places={places}
                  onFilter={props.onFilter}
                  filterOf={(code) => countryFilter(code, timeZones, source)}
                />
              </div>
            ),
        },
        {
          id: "languages",
          title: "Languages",
          body: (
            <BarList
              items={languageItems}
              limit={PANEL_ROWS}
              onFilter={props.onFilter}
              columns={{ name: "Language", value: "Visitors" }}
            />
          ),
          action: (
            <Details
              shown={NARROW_ROWS}
              shownWide={PANEL_ROWS}
              title="Languages"
              dimension="languages"
              nameLabel="Language"
              valueLabel="Visitors"
              rows={languageRows}
              site={site}
              from={from}
              to={to}
            />
          ),
        },
      ]}
    />
  );
}
