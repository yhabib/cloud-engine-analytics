import { useEffect, useRef, useState } from "preact/hooks";
import { Tabs } from "../components/Tabs.tsx";
import { FILTER_DAYS_NOTICE, FILTER_PARTIAL_NOTICE } from "../lib/filters.ts";
import { Sparkline } from "../components/Sparkline.tsx";
import { eventTrend } from "../lib/event-trend.ts";
import { eventRate, eventUnit, grouped, rejectedText } from "../lib/ledger.ts";
import { type Filter, isoOfDay } from "../lib/shared.ts";
import { Details } from "./Details.tsx";
import { keyFilter } from "./row-filters.ts";
import { type BarItem, BarList } from "./BarList.tsx";
import type { SiteEventRow, SiteState } from "./types.ts";

function TrendIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="M1 12l4-5 3 3 4-6 3 4" fill="none" stroke="currentColor" stroke-width="1.5" />
    </svg>
  );
}

const TRACK_SNIPPET = 'window.cea?.track("signup")';
const COPY_RESET_MS = 2000;

function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      class="button button--secondary button--sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel("Copied");
        } catch {
          setLabel("Copy failed");
        }
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setLabel("Copy"), COPY_RESET_MS);
      }}
    >
      {label}
    </button>
  );
}

// The events, with an optional per-day trend and the rejected note below.
export function Events(props: {
  state: SiteState;
  onSelect: (key: string | null) => void;
  onFilter?: (filter: Filter) => void;
}) {
  const { state, onSelect } = props;
  const stats = state.stats as NonNullable<SiteState["stats"]>;
  const rows = [...stats.events].sort(
    (a, b) =>
      (Number(b.visitors) || 0) - (Number(a.visitors) || 0) ||
      (Number(b.count) || 0) - (Number(a.count) || 0) ||
      a.name.localeCompare(b.name),
  );
  const picked = state.eventProps.event;
  const active = picked !== null && rows.some((r) => r.name === picked) ? picked : null;
  useEffect(() => {
    if (picked !== null && active === null) onSelect(null);
  }, [picked, active, onSelect]);

  // Realtime loads today only, so its divisor is today's visitors; never mix in another window.
  const divisor = state.range === "realtime" && stats.from !== stats.to ? undefined : stats.total?.visitors;
  const items: BarItem[] = rows.map((e) => ({
    id: e.name,
    label: <span>{e.name}</span>,
    filter: keyFilter("event", e.name),
    name: e.name,
    after: (
      <button
        type="button"
        class="ledger-trend-btn"
        aria-label={`Select ${e.name}`}
        title={`Select ${e.name}`}
        aria-pressed={active === e.name}
        onClick={() => onSelect(active === e.name ? null : e.name)}
      >
        <TrendIcon />
      </button>
    ),
    value: Number(e.visitors) || 0,
    rate: eventRate(e.visitors, divisor),
    second: {
      text: grouped(Number(e.count) || 0),
      label: `${grouped(Number(e.count) || 0)} ${eventUnit(Number(e.count) || 0)}`,
    },
  }));
  const trend =
    active !== null && stats.eventDays.length > 0 ? eventTrend(stats.eventDays, active, stats.from, stats.to) : null;
  const counts = trend ? trend.map((d) => d.count) : null;
  const trendTotal = counts ? counts.reduce((a, b) => a + b, 0) : 0;
  const firstDate = isoOfDay(stats.from);
  const lastDate = isoOfDay(stats.to);
  const ep = state.eventProps;
  const propsData = ep.status === "ready" && active !== null ? ep.data : null;
  // The line is for the owner, who can act on it.
  const rejected = state.owner ? rejectedText(stats.rejected) : "";
  return (
    <>
      {items.length ? (
        <div class="ledger-events">
          <BarList
            items={items}
            limit={items.length}
            shared={false}
            rates
            columns={{
              name: "Event",
              value: "Visitors",
              rate: "Rate",
              second: "Times",
            }}
            onFilter={props.onFilter}
          />
          <Details
            label="Details"
            title="Events"
            dimension="events"
            nameLabel="Event"
            valueLabel="Times"
            rows={rows.map((r) => ({
              name: r.name,
              value: Number(r.count) || 0,
            }))}
            site={stats.site}
            from={stats.from}
            to={stats.to}
          />
          {active !== null && counts ? (
            <div class="ledger-trend">
              <h3 class="ledger-trend__title">{active} per day</h3>
              <Sparkline
                values={counts}
                label={`${active} per day, ${firstDate} to ${lastDate}: ${grouped(trendTotal)} times`}
              />
              <div class="ledger-trend__dates">
                <span>{firstDate}</span>
                <span>{lastDate}</span>
              </div>
            </div>
          ) : null}
          <p class="ledger-note">Rate: the percent of visitors who sent the event.</p>
        </div>
      ) : !state.owner ? (
        // The snippet is a task for the owner. A viewer gets one quiet line.
        <p class="ledger-events ledger-events--quiet">No custom events in this period.</p>
      ) : (
        <div class="panel-empty ledger-events">
          <p>No custom events in this period. Send the first one from your page:</p>
          <div class="ledger-snippet">
            <code>{TRACK_SNIPPET}</code>
            <CopyButton text={TRACK_SNIPPET} />
          </div>
        </div>
      )}
      {active !== null && ep.status === "error" ? (
        <p class="ledger-line" role="alert">
          {ep.error}
        </p>
      ) : null}
      {active !== null && propsData && propsData.props.length > 0 ? (
        <PropTabs state={state} event={active} data={propsData} onFilter={props.onFilter} />
      ) : null}
      {rejected ? <p class="ledger-note ledger-rejected-note">{rejected}</p> : null}
    </>
  );
}

function PropTabs(props: {
  state: SiteState;
  event: string;
  data: NonNullable<SiteState["eventProps"]["data"]>;
  onFilter?: (filter: Filter) => void;
}) {
  const { state, data, onFilter } = props;
  const eventName = props.event.split(":", 1)[0];
  const from = state.eventProps.from ?? state.from ?? 0;
  const to = state.to ?? 0;
  const clipped =
    data.firstDay === null || (state.from !== null && data.firstDay > state.from) || state.range === "12m";
  const tabs = data.props.map((prop) => {
    const items: BarItem[] = prop.values.map((v) => ({
      id: v.value,
      label: <span>{v.value}</span>,
      filter: keyFilter(`prop:${prop.name}`, v.value),
      name: v.value,
      after: <span class="ledger-of">{`${grouped(v.visitors)} visitors`}</span>,
      value: v.count,
      unit: eventUnit,
    }));
    return {
      id: `prop-${prop.name}`,
      title: prop.name,
      body: <BarList items={items} limit={items.length} shared onFilter={onFilter} />,
      action: (
        <Details
          label="Details"
          title={prop.name}
          noun="values"
          dimension={`prop-${prop.name}`}
          nameLabel="Value"
          valueLabel="Times"
          rows={prop.values.map((v) => ({
            name: v.value,
            value: v.count,
            visitors: v.visitors,
          }))}
          extraColumns={[
            {
              label: "Visitors",
              text: (r) => grouped(r.visitors),
              csv: (r) => r.visitors,
            },
          ]}
          site={state.site}
          from={from}
          to={to}
        />
      ),
    };
  });
  const after =
    clipped || data.partial ? (
      <>
        {clipped ? (
          <p class="ledger-note">
            {state.eventProps.from !== null ? `From ${isoOfDay(state.eventProps.from)}. ` : ""}
            {FILTER_DAYS_NOTICE}
          </p>
        ) : null}
        {data.partial ? <p class="ledger-note">{FILTER_PARTIAL_NOTICE}</p> : null}
      </>
    ) : undefined;
  return <Tabs title={`Properties of ${eventName}`} name="event-props" tabs={tabs} after={after} plain />;
}
