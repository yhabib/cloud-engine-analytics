import type { ComponentChildren } from "preact";
import type { Filter } from "../lib/shared.ts";
import { barWidth, grouped, shares } from "../lib/ledger.ts";

export type BarItem = {
  id: string;
  label: ComponentChildren;
  value: number | null;
  keyClass?: string;
  // Shown instead of the grouped value.
  text?: string;
  unit?: (n: number) => string;
  rate?: string;
  second?: { text: string; label?: string };
  // Makes the label a button that adds this filter (needs onFilter on the list).
  filter?: Filter;
  // The display name, for the button title.
  name?: string;
  // Shown after the label, outside the filter button.
  after?: ComponentChildren;
};

export const EMPTY_TEXT = "No data for this period.";
export const FIRST_ROWS = 10;
export const SECOND_ROWS = 5;

export function Empty() {
  return <p class="ledger-empty">{EMPTY_TEXT}</p>;
}

// The ledger rows: label, value, share, rate and a bar. No items: the empty text.
export function BarList(props: {
  items: BarItem[];
  limit: number;
  shared?: boolean;
  fixedMax?: number;
  rates?: boolean;
  onFilter?: (filter: Filter) => void;
}) {
  const { items, limit, shared = true, fixedMax, rates = false, onFilter } = props;
  if (!items.length) return <Empty />;
  const pct = shares(items.map((i) => i.value ?? 0));
  const shown = items.slice(0, limit);
  const max = fixedMax ?? Math.max(0, ...shown.map((i) => i.value ?? 0));
  const cls = (shared ? "ledger-rows" : "ledger-rows ledger-rows--plain") + (rates ? " ledger-rows--rates" : "");
  return (
    <ul class={cls}>
      {shown.map((item, n) => {
        const { value, second } = item;
        const text =
          value === null ? "" : (item.text ?? (item.unit ? `${grouped(value)} ${item.unit(value)}` : grouped(value)));
        const filter = item.filter;
        const label =
          onFilter && filter ? (
            <button
              type="button"
              class="ledger-pick"
              title={`Show only ${item.name ?? filter.keys[0]}`}
              onClick={() => onFilter(filter)}
            >
              {item.label}
            </button>
          ) : (
            item.label
          );
        return (
          <li class={second ? "ledger-row ledger-row--second" : "ledger-row"} key={item.id}>
            <span class={item.keyClass ? `ledger-key ${item.keyClass}` : "ledger-key"}>
              {label}
              {item.after}
            </span>
            <span class="ledger-value">{text}</span>
            {shared ? <span class="ledger-share">{pct[n]}%</span> : null}
            {item.rate ? (
              <span
                class="ledger-share"
                role="img"
                title={`${item.rate} of visitors`}
                aria-label={`${item.rate} of visitors`}
              >
                {item.rate}
              </span>
            ) : null}
            {second?.label ? (
              <span class="ledger-share" role="img" title={second.label} aria-label={second.label}>
                {second.text}
              </span>
            ) : second ? (
              <span class="ledger-share">{second.text}</span>
            ) : null}
            {value !== null && <span class="ledger-bar" style={`width:${barWidth(value, max)}%`} aria-hidden="true" />}
          </li>
        );
      })}
    </ul>
  );
}
