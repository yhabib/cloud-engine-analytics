import { Tabs } from "../components/Tabs.tsx";
import { noneLabel, referrerName, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import { BarList, FIRST_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { SourceIcon } from "./icons.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteStats } from "./types.ts";

export function Sources(props: { stats: SiteStats; onFilter?: (filter: Filter) => void }) {
  const s = props.stats;
  const tab = (
    id: string,
    dimension: FilterDimension,
    title: string,
    nameLabel: string,
    data: SiteStats["referrers"],
    nameOf: (key: string) => string,
    noun?: string,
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
      filter: keyFilter(dimension, key),
      name,
    }));
    return {
      id,
      title,
      body: (
        <BarList
          items={items}
          limit={FIRST_ROWS}
          onFilter={props.onFilter}
          columns={{ name: nameLabel, value: "Visitors" }}
        />
      ),
      action: (
        <Details
          title={title}
          noun={noun}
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
        tab("referrers", "referrer", "Referrers", "Referrer", s.referrers, referrerName),
        tab(
          "utm-sources",
          "utmSource",
          "Source",
          "Source",
          s.utmSources,
          (key) => noneLabel(key, "No source"),
          "sources",
        ),
        tab(
          "utm-mediums",
          "utmMedium",
          "Medium",
          "Medium",
          s.utmMediums,
          (key) => noneLabel(key, "No medium"),
          "mediums",
        ),
        tab(
          "utm-campaigns",
          "utmCampaign",
          "Campaign",
          "Campaign",
          s.utmCampaigns,
          (key) => noneLabel(key, "No campaign"),
          "campaigns",
        ),
        tab("refs", "ref", "Ref", "Ref", s.refs, (key) => noneLabel(key, "No ref"), "refs"),
      ]}
    />
  );
}
