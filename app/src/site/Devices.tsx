import type { ComponentType } from "preact";
import { Tabs, type TabSpec } from "../components/Tabs.tsx";
import { deviceName, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import { BarList, NARROW_ROWS, PANEL_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { BrowserIcon, SystemIcon } from "./icons.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteStats } from "./types.ts";

export function Devices(props: { stats: SiteStats; onFilter?: (filter: Filter) => void }) {
  const s = props.stats;
  const tab = (
    id: string,
    dimension: FilterDimension,
    title: string,
    nameLabel: string,
    data: SiteStats["devices"],
    Icon?: ComponentType<{ name: string }>,
    nameOf = (key: string) => key,
  ): TabSpec => {
    const rows = sortBy<SiteStats["devices"][number]>(data, visitorsOf).map((r) => ({
      key: r.key,
      name: nameOf(r.key),
      value: visitorsOf(r),
    }));
    const items = rows.map(({ key, name, value }) => ({
      id: key,
      label: (
        <>
          {Icon && <Icon name={key} />}
          <span>{name}</span>
        </>
      ),
      value,
      filter: keyFilter(dimension, key),
      name,
    }));
    return {
      id,
      title,
      body: (
        <BarList
          items={items}
          limit={PANEL_ROWS}
          onFilter={props.onFilter}
          columns={{ name: nameLabel, value: "Visitors" }}
        />
      ),
      action: (
        <Details
          shown={NARROW_ROWS}
          shownWide={PANEL_ROWS}
          title={title}
          dimension={id}
          nameLabel={nameLabel}
          valueLabel="Visitors"
          rows={rows}
          site={s.site}
          from={s.from}
          to={s.to}
        />
      ),
    };
  };
  return (
    <Tabs
      title="Devices"
      name="devices"
      tabs={[
        tab("browsers", "browser", "Browsers", "Browser", s.browsers, BrowserIcon),
        tab("systems", "os", "Systems", "System", s.oses, SystemIcon),
        tab("screens", "device", "Screens", "Screen", s.devices, undefined, deviceName),
      ]}
    />
  );
}
