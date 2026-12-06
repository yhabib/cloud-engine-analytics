import type { ComponentChildren } from "preact";
import { Tabs } from "../components/Tabs.tsx";
import { type BarItem, BarList, FIRST_ROWS } from "./BarList.tsx";
import { SourceIcon } from "./icons.tsx";
import { noneLabel, referrerName, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { SiteStats } from "./types.ts";

type Row = { key: string; visitors?: unknown };

function items(rows: unknown, label: (r: Row) => ComponentChildren): BarItem[] {
  return sortBy<Row>(rows, visitorsOf).map((r) => ({ id: r.key, label: label(r), value: visitorsOf(r) }));
}

const plain = (fallback: string) => (r: Row) => <span>{noneLabel(r.key, fallback)}</span>;

export function Sources(props: { stats: SiteStats }) {
  const s = props.stats;
  const tab = (id: string, title: string, rows: unknown, label: (r: Row) => ComponentChildren) => ({
    id,
    title,
    body: <BarList items={items(rows, label)} limit={FIRST_ROWS} />,
  });
  return (
    <Tabs
      title="Sources"
      name="sources"
      tabs={[
        tab("referrers", "Referrers", s.referrers, (r) => (
          <>
            <SourceIcon host={r.key} />
            <span>{referrerName(r.key)}</span>
          </>
        )),
        tab("utm-sources", "Source", s.utmSources, plain("No source")),
        tab("utm-mediums", "Medium", s.utmMediums, plain("No medium")),
        tab("utm-campaigns", "Campaign", s.utmCampaigns, plain("No campaign")),
        tab("refs", "Ref", s.refs, plain("No ref")),
      ]}
    />
  );
}
