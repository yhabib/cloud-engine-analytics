import { Tabs } from "../components/Tabs.tsx";
import { bounceRows, entryRows, exitRows, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter } from "../lib/shared.ts";
import { BarList, FIRST_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteStats } from "./types.ts";

export function Pages(props: { stats: SiteStats; onFilter?: (filter: Filter) => void }) {
  const s = props.stats;
  const top = sortBy<SiteStats["paths"][number]>(s.paths, visitorsOf).map((r) => ({
    key: r.key,
    value: visitorsOf(r),
  }));
  const tab = (id: string, title: string, valueLabel: string, rows: typeof top, percent = false) => ({
    id,
    title,
    body: (
      <BarList
        items={rows.map(({ key, value }) => ({
          id: key,
          label: <span>{key}</span>,
          value,
          keyClass: "ledger-path",
          filter: keyFilter("path", key),
          name: key,
          text: percent ? `${value}%` : undefined,
        }))}
        limit={FIRST_ROWS}
        shared={!percent}
        fixedMax={percent ? 100 : undefined}
        onFilter={props.onFilter}
      />
    ),
    action: (
      <Details
        title={title}
        dimension={id}
        nameLabel="Page"
        valueLabel={valueLabel}
        rows={rows.map(({ key, value }) => ({ name: key, value }))}
        shared={!percent}
        percent={percent}
        site={s.site}
        from={s.from}
        to={s.to}
      />
    ),
  });
  return (
    <Tabs
      title="Pages"
      name="pages"
      tabs={[
        tab("top-pages", "Top pages", "Visitors", top),
        tab("entry-pages", "Entry pages", "Entries", entryRows(s.pages)),
        tab("exit-pages", "Exit pages", "Exits", exitRows(s.exitPages)),
        tab("bounce-pages", "Bounce rate", "Bounce rate (%)", bounceRows(s.pages), true),
      ]}
    />
  );
}
