import { type BarItem, BarList } from "./BarList.tsx";
import { eventUnit, rateOf, rejectedText, sortBy } from "../lib/ledger.ts";
import type { SiteEventRow, SiteStats } from "./types.ts";

// The events, with the rejected note below.
export function Events(props: { stats: SiteStats }) {
  const { stats } = props;
  const rows = sortBy<SiteEventRow>(stats.events, (e) => Number(e.count) || 0);
  const total = stats.total?.visitors;
  const items: BarItem[] = rows.map((e) => ({
    id: e.name,
    label: <span>{e.name}</span>,
    value: Number(e.count) || 0,
    unit: eventUnit,
    rate: rateOf(e.visitors, total),
  }));
  const rejected = rejectedText(stats.rejected);
  return (
    <>
      {items.length ? (
        <section class="ledger-events">
          <div class="ledger-head">
            <h2 class="ledger-title">Events</h2>
            <span class="ledger-of">percent of visitors who sent the event</span>
          </div>
          <BarList items={items} limit={items.length} shared={false} rates />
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
