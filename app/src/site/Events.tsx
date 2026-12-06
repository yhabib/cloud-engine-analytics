import { useEffect, useState } from "preact/hooks";
import { Sparkline } from "../components/Sparkline.tsx";
import { eventTrend } from "../lib/event-trend.ts";
import { eventUnit, grouped, rateOf, rejectedText, sortBy } from "../lib/ledger.ts";
import { isoOfDay } from "../lib/shared.ts";
import { Details } from "./Details.tsx";
import { type BarItem, BarList } from "./BarList.tsx";
import type { SiteEventRow, SiteStats } from "./types.ts";

// The events, with an optional per-day trend and the rejected note below.
export function Events(props: { stats: SiteStats }) {
  const { stats } = props;
  const rows = sortBy<SiteEventRow>(stats.events, (e) => Number(e.count) || 0);
  const [picked, setPicked] = useState<string | null>(null);
  const active = picked !== null && rows.some((r) => r.name === picked) ? picked : null;
  useEffect(() => {
    if (picked !== null && active === null) setPicked(null);
  }, [picked, active]);

  const total = stats.total?.visitors;
  const items: BarItem[] = rows.map((e) => ({
    id: e.name,
    label: (
      <button
        type="button"
        class="ledger-pick"
        aria-pressed={active === e.name}
        onClick={() => setPicked((cur) => (cur === e.name ? null : e.name))}
      >
        {e.name}
      </button>
    ),
    value: Number(e.count) || 0,
    unit: eventUnit,
    rate: rateOf(e.visitors, total),
  }));
  const trend = active !== null ? eventTrend(stats.eventDays, active, stats.from, stats.to) : null;
  const counts = trend ? trend.map((d) => d.count) : null;
  const trendTotal = counts ? counts.reduce((a, b) => a + b, 0) : 0;
  const firstDate = isoOfDay(stats.from);
  const lastDate = isoOfDay(stats.to);
  const rejected = rejectedText(stats.rejected);
  return (
    <>
      {items.length ? (
        <section class="ledger-events">
          <div class="ledger-head">
            <h2 class="ledger-title">Events</h2>
            <span class="ledger-of">percent of visitors who sent the event</span>
            <Details
              title="Events"
              dimension="events"
              nameLabel="Event"
              valueLabel="Times"
              rows={items.map((i) => ({ name: i.id, value: i.value }))}
              site={stats.site}
              from={stats.from}
              to={stats.to}
            />
          </div>
          <BarList items={items} limit={items.length} shared={false} rates />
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
        </section>
      ) : (
        <section class="ledger-events ledger-events--empty">
          <h2 class="ledger-title">Events</h2>
          <p class="ledger-line">
            No custom events in this period. Send the first one with <code>window.cea?.track("signup")</code>
          </p>
        </section>
      )}
      {rejected ? <p class="ledger-note ledger-rejected-note">{rejected}</p> : null}
    </>
  );
}
