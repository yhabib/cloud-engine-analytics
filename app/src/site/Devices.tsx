import type { ComponentType } from "preact";
import { Tabs } from "../components/Tabs.tsx";
import { deviceName, sortBy, visitorsOf } from "../lib/ledger.ts";
import { BarList, SECOND_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { BrowserIcon, ScreenIcon, SystemIcon } from "./icons.tsx";
import type { SiteStats } from "./types.ts";

export function Devices(props: { stats: SiteStats }) {
  const s = props.stats;
  const tab = (
    id: string,
    title: string,
    nameLabel: string,
    data: SiteStats["devices"],
    Icon: ComponentType<{ name: string }>,
    nameOf = (key: string) => key,
  ) => {
    const rows = sortBy<SiteStats["devices"][number]>(data, visitorsOf).map((r) => ({
      key: r.key,
      name: nameOf(r.key),
      value: visitorsOf(r),
    }));
    const items = rows.map(({ key, name, value }) => ({
      id: key,
      label: (
        <>
          <Icon name={key} />
          <span>{name}</span>
        </>
      ),
      value,
    }));
    return {
      id,
      title,
      body: <BarList items={items} limit={SECOND_ROWS} />,
      action: (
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
      ),
    };
  };
  return (
    <Tabs
      title="Devices"
      name="devices"
      tabs={[
        tab("browsers", "Browsers", "Browser", s.browsers, BrowserIcon),
        tab("systems", "Systems", "System", s.oses, SystemIcon),
        tab("screens", "Screens", "Screen", s.devices, ScreenIcon, deviceName),
      ]}
    />
  );
}
