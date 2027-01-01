import { PanelError } from "../components/LoadError.tsx";
import { FILTER_PARTIAL_NOTICE, rawDaysNote } from "../lib/filters.ts";
import { finishText, funnelRows, leftText, percentText, stepLabel } from "../lib/funnels.ts";
import { grouped } from "../lib/ledger.ts";
import { funnelsLink } from "../lib/links.ts";
import { RuledRows } from "./BarList.tsx";
import type { SiteActions, SiteState } from "./types.ts";

export const FUNNEL_HELP =
  "A funnel counts the steps of one day. It does not cross midnight: a visitor who does step 1 before midnight and step 2 after reaches only step 1.";

// The selected funnel of a site: visitors and drop-off of each step.
export function Funnels(props: { state: SiteState; actions: Pick<SiteActions, "selectFunnel" | "retry"> }) {
  const { state, actions } = props;
  if (state.range === "realtime") return null;

  const { funnels } = state;
  if (!funnels.list && !funnels.listError) {
    return (
      <div class="ledger-funnels">
        <RuledRows count={3} />
      </div>
    );
  }
  if (funnels.listError)
    return <PanelError text="The funnels did not load." error={funnels.listError} onRetry={actions.retry} />;

  const list = funnels.list ?? [];
  if (list.length === 0) {
    return state.owner ? (
      <div class="panel-empty ledger-funnels">
        <p>No funnels yet.</p>
        <a class="button button--primary" href={funnelsLink(state.site, state.canister)}>
          Add a funnel
        </a>
      </div>
    ) : (
      <p class="panel-empty ledger-funnels">This site has no funnels yet.</p>
    );
  }

  const funnel = list.find((f) => f.name === funnels.selected) ?? list[0];
  const data = funnels.data;
  const picker = (
    <div class="funnel-pick">
      <label for="funnel-select">Funnel</label>
      <select
        class="select"
        id="funnel-select"
        value={funnel.name}
        onChange={(e) => actions.selectFunnel(e.currentTarget.value)}
      >
        {list.map((f) => (
          <option key={f.name} value={f.name}>
            {f.name}
          </option>
        ))}
      </select>
    </div>
  );
  const help = <p class="ledger-note">{FUNNEL_HELP}</p>;
  if (funnels.status !== "ready" || !data) {
    return (
      <div class="ledger-funnels">
        {picker}
        {funnels.status === "error" ? (
          <PanelError text="The funnel did not load." error={funnels.error} onRetry={actions.retry} />
        ) : (
          <RuledRows count={3} />
        )}
        {help}
      </div>
    );
  }

  const rows = funnelRows(funnel.steps, data.visitors);
  const note = rawDaysNote("Funnels", state, data.firstDay, funnels.from);

  return (
    <div class="ledger-funnels">
      {picker}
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
      {note ? <p class="ledger-note">{note}</p> : null}
      {data.partial ? <p class="ledger-note">{FILTER_PARTIAL_NOTICE}</p> : null}
    </div>
  );
}
