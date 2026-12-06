import type { ComponentChildren } from "preact";
import { Tabs } from "../components/Tabs.tsx";
import { BarList, SECOND_ROWS } from "./BarList.tsx";
import { BrowserIcon, ScreenIcon, SystemIcon } from "./icons.tsx";
import { deviceName, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { SiteStats } from "./types.ts";

type Row = { key: string; visitors?: unknown };

function tab(id: string, title: string, rows: unknown, label: (r: Row) => ComponentChildren) {
  const items = sortBy<Row>(rows, visitorsOf).map((r) => ({ id: r.key, label: label(r), value: visitorsOf(r) }));
  return { id, title, body: <BarList items={items} limit={SECOND_ROWS} /> };
}

export function Devices(props: { stats: SiteStats }) {
  const s = props.stats;
  return (
    <Tabs
      title="Devices"
      name="devices"
      tabs={[
        tab("browsers", "Browsers", s.browsers, (r) => (
          <>
            <BrowserIcon name={r.key} />
            <span>{r.key}</span>
          </>
        )),
        tab("systems", "Systems", s.oses, (r) => (
          <>
            <SystemIcon name={r.key} />
            <span>{r.key}</span>
          </>
        )),
        tab("screens", "Screens", s.devices, (r) => (
          <>
            <ScreenIcon name={r.key} />
            <span>{deviceName(r.key)}</span>
          </>
        )),
      ]}
    />
  );
}
