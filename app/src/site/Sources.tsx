import { Tabs } from "../components/Tabs.tsx";
import { channelRows, sourceName } from "../lib/channels.ts";
import { noneLabel, referrerName, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import { BarList, NARROW_ROWS, PANEL_ROWS } from "./BarList.tsx";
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
    const items = rows.map(({ key, name, value }) => {
      // A known host reads as its name in the panel ("X" for t.co); the host stays in the title.
      const shown = id === "referrers" ? sourceName(key) : name;
      return {
        id: key,
        label: (
          <>
            {id === "referrers" && <SourceIcon host={key} />}
            <span title={shown === name ? undefined : key}>{shown === key ? name : shown}</span>
          </>
        ),
        value,
        filter: keyFilter(dimension, key),
        // The row button lies over the label, so its title holds the host too.
        name: shown === name ? name : `${shown} (${key})`,
      };
    });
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
  // The visitors of a channel are a sum over its hosts.
  const channels = channelRows(s.referrers).map(({ channel, visitors, keys }) => ({
    key: channel,
    name: channel,
    value: visitors,
    filter: { dimension: "referrer" as const, keys },
  }));
  const channelTab = {
    id: "channels",
    title: "Channels",
    body: (
      <BarList
        items={channels.map(({ key, name, value, filter }) => ({
          id: key,
          label: <span>{name}</span>,
          value,
          filter,
          name,
        }))}
        limit={PANEL_ROWS}
        onFilter={props.onFilter}
        columns={{ name: "Channel", value: "Visitors" }}
      />
    ),
    action: (
      <Details
        shown={NARROW_ROWS}
        shownWide={PANEL_ROWS}
        title="Channels"
        noun="channels"
        dimension="channels"
        nameLabel="Channel"
        valueLabel="Visitors"
        rows={channels}
        site={s.site}
        from={s.from}
        to={s.to}
      />
    ),
  };
  return (
    <Tabs
      title="Sources"
      name="sources"
      tabs={[
        channelTab,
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
