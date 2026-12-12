import type { ComponentChildren } from "preact";
import { FILTER_DAYS_NOTICE, FILTER_PARTIAL_NOTICE } from "../lib/filters.ts";
import { finishText, funnelRows, leftText, percentText, stepLabel } from "../lib/funnels.ts";
import { grouped } from "../lib/ledger.ts";
import { funnelsLink } from "../lib/links.ts";
import { isoOfDay } from "../lib/shared.ts";
import { RuledRows } from "./BarList.tsx";
import type { SiteActions, SiteState } from "./types.ts";

export const FUNNEL_HELP =
  "A funnel counts the steps of one day. It does not cross midnight: a visitor who does step 1 before midnight and step 2 after reaches only step 1.";

// The selected funnel of a site: visitors and drop-off of each step.
export function Funnels(props: { state: SiteState; actions: Pick<SiteActions, "selectFunnel"> }) {
  const { state, actions } = props;
  if (state.range === "realtime") return null;

  const { funnels } = state;
  const title = (
    <h2 class="ledger-title" id="funnels-heading">
      Funnels
    </h2>
  );
  const shell = (children: ComponentChildren) => (
    <section class="ledger-goals ledger-goals--empty" aria-labelledby="funnels-heading">
      {title}
      {children}
    </section>
  );

  if (!funnels.list && !funnels.listError) {
    return (
      <section class="ledger-goals" aria-labelledby="funnels-heading">
        <div class="ledger-head">{title}</div>
        <RuledRows count={3} />
      </section>
    );
  }
  if (funnels.listError)
    return shell(
      <p class="ledger-line" role="alert">
        {funnels.listError}
      </p>,
    );

  const list = funnels.list ?? [];
  if (list.length === 0) {
    return shell(
      <p class="ledger-line">
        {state.owner ? (
          <>
            No funnels yet. <a href={funnelsLink(state.site, state.canister)}>Add a funnel</a>
          </>
        ) : (
          "This site has no funnels yet."
        )}
      </p>,
    );
  }

  const funnel = list.find((f) => f.name === funnels.selected) ?? list[0];
  const data = funnels.data;
  const picker = (
    <div class="funnel-pick">
      <label for="funnel-select">Funnel</label>
      <select id="funnel-select" value={funnel.name} onChange={(e) => actions.selectFunnel(e.currentTarget.value)}>
        {list.map((f) => (
          <option key={f.name} value={f.name}>
            {f.name}
          </option>
        ))}
      </select>
    </div>
  );
  const help = <p class="ledger-note">{FUNNEL_HELP}</p>;
  const head = (
    <>
      {title}
      {picker}
    </>
  );

  if (funnels.status !== "ready" || !data) {
    return (
      <section class="ledger-goals" aria-labelledby="funnels-heading">
        <div class="ledger-head">{head}</div>
        {funnels.status === "error" ? (
          <p class="ledger-line" role="alert">
            {funnels.error}
          </p>
        ) : (
          <RuledRows count={3} />
        )}
        {help}
      </section>
    );
  }

  const rows = funnelRows(funnel.steps, data.visitors);
  const clipped =
    data.firstDay === null ||
    (state.from !== null && data.firstDay > state.from) ||
    state.range === "12m" ||
    state.filterInfo?.clipped;

  return (
    <section class="ledger-goals" aria-labelledby="funnels-heading">
      <div class="ledger-head">{head}</div>
      <ol class="funnel-steps">
        {rows.map((row, i) => (
          <li class="funnel-step" key={i}>
            <div class="funnel-top">
              <span class="funnel-label">{stepLabel(funnel.steps[i])}</span>
              <span class="funnel-visitors">
                {grouped(row.visitors)}
                <span class="visually-hidden"> visitors</span>
              </span>
              <span class="funnel-share">
                {percentText(row.ofFirst)}
                <span class="visually-hidden"> of step 1</span>
              </span>
            </div>
            <div class="funnel-track">
              <div class="funnel-fill" style={`width:${row.ofFirst ?? 0}%`} aria-hidden="true" />
            </div>
            <div class="funnel-left">{i === rows.length - 1 ? finishText(data.visitors) : leftText(row)}</div>
          </li>
        ))}
      </ol>
      {help}
      {clipped ? (
        <p class="ledger-note">
          {funnels.from !== null ? `From ${isoOfDay(funnels.from)}. ` : ""}
          {FILTER_DAYS_NOTICE}
        </p>
      ) : null}
      {data.partial ? <p class="ledger-note">{FILTER_PARTIAL_NOTICE}</p> : null}
    </section>
  );
}
