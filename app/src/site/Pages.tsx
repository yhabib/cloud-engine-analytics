import { Tabs, type TabSpec } from "../components/Tabs.tsx";
import { docsUrl } from "../lib/docs-url.ts";
import { durationText, engagementRows, hasEngagement } from "../lib/engagement.ts";
import { bounceRows, entryRows, exitRows, sortBy, visitorsOf } from "../lib/ledger.ts";
import type { Filter } from "../lib/shared.ts";
import { BarList, PANEL_ROWS } from "./BarList.tsx";
import { Details } from "./Details.tsx";
import { keyFilter } from "./row-filters.ts";
import type { SiteStats } from "./types.ts";

const depthText = (depth: number | null) => (depth === null ? "" : `${depth}%`);

export function Pages(props: {
  stats: SiteStats;
  owner: boolean;
  filtered: boolean;
  onFilter?: (filter: Filter) => void;
}) {
  const s = props.stats;
  const top = sortBy<SiteStats["paths"][number]>(s.paths, visitorsOf).map((r) => ({
    key: r.key,
    value: visitorsOf(r),
  }));
  const tab = (
    id: string,
    title: string,
    short: string,
    valueLabel: string,
    rows: typeof top,
    percent = false,
    noun?: string,
  ) => ({
    id,
    title,
    short,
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
        limit={PANEL_ROWS}
        shared={!percent}
        fixedMax={percent ? 100 : undefined}
        onFilter={props.onFilter}
        columns={{ name: "Page", value: valueLabel.replace(/ \(%\)$/, "") }}
      />
    ),
    action: (
      <Details
        title={title}
        noun={noun}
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
  const tabs: TabSpec[] = [
    tab("top-pages", "Top pages", "Top", "Visitors", top, false, "pages"),
    tab("entry-pages", "Entry pages", "Entry", "Entries", entryRows(s.pages)),
    tab("exit-pages", "Exit pages", "Exit", "Exits", exitRows(s.exitPages)),
    tab("bounce-pages", "Bounce rate", "Bounce", "Bounce rate (%)", bounceRows(s.pages), true, "pages"),
  ];
  const showEngagement = !props.filtered && hasEngagement(s.engagement);
  if (showEngagement) {
    const rows = engagementRows(s.pages, s.engagement);
    tabs.push({
      id: "engagement",
      title: "Engagement",
      body: (
        <BarList
          items={rows.map(({ key, seconds, depth }) => ({
            id: key,
            label: <span>{key}</span>,
            value: seconds,
            keyClass: "ledger-path",
            filter: keyFilter("path", key),
            name: key,
            text: durationText(seconds),
            second: {
              text: depthText(depth),
              label: depth === null ? undefined : `Scroll depth ${depth}%`,
            },
          }))}
          limit={PANEL_ROWS}
          shared={false}
          onFilter={props.onFilter}
          columns={{ name: "Page", value: "Time on page" }}
        />
      ),
      action: (
        <Details
          title="Engagement"
          noun="pages"
          dimension="engagement"
          nameLabel="Page"
          valueLabel="Time on page"
          csvValueLabel="Time on page (s)"
          valueText={durationText}
          rows={rows.map(({ key, seconds, depth }) => ({
            name: key,
            value: seconds,
            depth,
          }))}
          extraColumns={[
            {
              label: "Scroll depth (%)",
              text: ({ depth }) => depthText(depth),
              csv: ({ depth }) => depth ?? "",
            },
          ]}
          shared={false}
          site={s.site}
          from={s.from}
          to={s.to}
        />
      ),
    });
  }
  const hint = props.owner && !props.filtered && !showEngagement && (
    <p class="ledger-note" data-engagement-hint>
      To collect time on page and scroll depth, add <code>data-auto-events="engagement"</code> to the{" "}
      <code>tracker.auto.js</code> script tag. This costs about one more update call for each page view.{" "}
      <a href={docsUrl()}>Read the docs</a>
    </p>
  );
  return <Tabs title="Pages" name="pages" tabs={tabs} after={hint} />;
}
