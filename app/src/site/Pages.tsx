import { Tabs } from "../components/Tabs.tsx";
import { BarList, FIRST_ROWS } from "./BarList.tsx";
import { bounceRows, exitRows, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { SiteStats } from "./types.ts";

const PATH = "ledger-path";

export function Pages(props: { stats: SiteStats }) {
  const s = props.stats;
  const top = sortBy<{ key: string; visitors?: unknown }>(s.paths, visitorsOf).map((r) => ({
    id: r.key,
    label: <span>{r.key}</span>,
    value: visitorsOf(r),
    keyClass: PATH,
  }));
  const exits = exitRows(s.exitPages).map((r) => ({
    id: r.key,
    label: <span>{r.key}</span>,
    value: r.value,
    keyClass: PATH,
  }));
  const bounces = bounceRows(s.pages).map((r) => ({
    id: r.key,
    label: <span>{r.key}</span>,
    value: r.value,
    text: `${r.value}%`,
    keyClass: PATH,
  }));
  return (
    <Tabs
      title="Pages"
      name="pages"
      tabs={[
        { id: "top-pages", title: "Top pages", body: <BarList items={top} limit={FIRST_ROWS} /> },
        { id: "exit-pages", title: "Exit pages", body: <BarList items={exits} limit={FIRST_ROWS} /> },
        {
          id: "bounce-pages",
          title: "Bounce rate",
          body: <BarList items={bounces} limit={FIRST_ROWS} shared={false} fixedMax={100} />,
        },
      ]}
    />
  );
}
