import type { ComponentType } from "preact";
import { deviceName, shares, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import { BarList, SECOND_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { BrowserIcon, SystemIcon } from "./icons.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteStats } from "./types.ts";

// Ink steps of the screens bar by rank; further rows use the last one.
const STEPS = 3;
const SPLIT_MIN = 10;

export function Devices(props: { stats: SiteStats; onFilter?: (filter: Filter) => void }) {
  const s = props.stats;
  const section = (
    id: string,
    dimension: FilterDimension,
    title: string,
    nameLabel: string,
    data: SiteStats["devices"],
    Icon?: ComponentType<{ name: string }>,
    nameOf = (key: string) => key,
  ) => {
    const rows = sortBy<SiteStats["devices"][number]>(data, visitorsOf).map((r) => ({
      key: r.key,
      name: nameOf(r.key),
      value: visitorsOf(r),
    }));
    const pct = shares(rows.map((r) => r.value));
    const step = (n: number) => (n < STEPS ? n + 1 : 0);
    const items = rows.map(({ key, name, value }, n) => ({
      id: key,
      label: (
        <>
          {Icon ? <Icon name={key} /> : <i class={`ledger-swatch ledger-step-${step(n)}`} aria-hidden="true" />}
          <span>{name}</span>
        </>
      ),
      value,
      filter: keyFilter(dimension, key),
      name,
    }));
    const split =
      !Icon && rows.length > 0 ? (
        <div class="ledger-split" role="img" aria-label={rows.map((r, n) => `${r.name} ${pct[n]}%`).join(", ")}>
          {rows.map((r, n) => (
            <span key={r.key} class={`ledger-step-${step(n)}`} style={`flex:${pct[n]}`}>
              {pct[n] >= SPLIT_MIN ? `${pct[n]}%` : ""}
            </span>
          ))}
        </div>
      ) : null;
    return (
      <section class={`ledger-section ledger-section--${id}`}>
        <div class="ledger-head">
          <h2 class="ledger-title">{title}</h2>
        </div>
        {split}
        <BarList
          items={items}
          limit={SECOND_ROWS}
          onFilter={props.onFilter}
          columns={{ name: nameLabel, value: "Visitors" }}
        />
        <Details
          title={title}
          dimension={id}
          nameLabel={nameLabel}
          valueLabel="Visitors"
          rows={rows}
          site={s.site}
          from={s.from}
          to={s.to}
        />
      </section>
    );
  };
  return (
    <div class="ledger-strip">
      {section("browsers", "browser", "Browsers", "Browser", s.browsers, BrowserIcon)}
      {section("systems", "os", "Systems", "System", s.oses, SystemIcon)}
      {section("screens", "device", "Screens", "Screen", s.devices, undefined, deviceName)}
    </div>
  );
}
