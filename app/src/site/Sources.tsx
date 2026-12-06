import { Tabs } from "../components/Tabs.tsx";
import { noneLabel, referrerName, sortBy, visitorsOf } from "../lib/ledger.ts";
import { BarList, FIRST_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { SourceIcon } from "./icons.tsx";
import type { SiteStats } from "./types.ts";

export function Sources(props: { stats: SiteStats }) {
  const s = props.stats;
  const tab = (
    id: string,
    title: string,
    nameLabel: string,
    data: SiteStats["referrers"],
    nameOf: (key: string) => string,
  ) => {
    const rows = sortBy<SiteStats["referrers"][number]>(data, visitorsOf).map((r) => ({
      key: r.key,
      name: nameOf(r.key),
      value: visitorsOf(r),
    }));
    const items = rows.map(({ key, name, value }) => ({
      id: key,
      label: (
        <>
          {id === "referrers" && <SourceIcon host={key} />}
          <span>{name}</span>
        </>
      ),
      value,
    }));
    return {
      id,
      title,
      body: <BarList items={items} limit={FIRST_ROWS} />,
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
      title="Sources"
      name="sources"
      tabs={[
        tab("referrers", "Referrers", "Referrer", s.referrers, referrerName),
        tab("utm-sources", "Source", "Source", s.utmSources, (key) => noneLabel(key, "No source")),
        tab("utm-mediums", "Medium", "Medium", s.utmMediums, (key) => noneLabel(key, "No medium")),
        tab("utm-campaigns", "Campaign", "Campaign", s.utmCampaigns, (key) => noneLabel(key, "No campaign")),
        tab("refs", "Ref", "Ref", s.refs, (key) => noneLabel(key, "No ref")),
      ]}
    />
  );
}
