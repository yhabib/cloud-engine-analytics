import { type ComponentChildren, createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Filter, FilterDimension } from "../lib/shared.ts";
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

// The filters now applied, so a row can show it is pressed and remove its own filter.
export const ActiveFilters = createContext<{
  filters: readonly Filter[];
  onRemove?: (dimension: FilterDimension) => void;
}>({ filters: [] });

const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k) => b.includes(k));

function Check() {
  return (
    <svg class="ledger-check" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="1.75" />
    </svg>
  );
}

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
  // Column heads above the rows, on the same grid.
  columns?: { name: string; value: string; rate?: string; second?: string };
}) {
  const { items, limit, shared = true, fixedMax, rates = false, onFilter, columns } = props;
  const active = useContext(ActiveFilters);
  if (!items.length) return <Empty />;
  const pct = shares(items.map((i) => i.value ?? 0));
  const shown = items.slice(0, limit);
  const max = fixedMax ?? Math.max(0, ...shown.map((i) => i.value ?? 0));
  const cls = (shared ? "ledger-rows" : "ledger-rows ledger-rows--plain") + (rates ? " ledger-rows--rates" : "");
  return (
    <>
      {columns ? (
        <div
          class={`ledger-colhead${shared ? "" : " ledger-colhead--plain"}${columns.second ? " ledger-colhead--second" : ""}`}
          aria-hidden="true"
        >
          <span>{columns.name}</span>
          <span>{columns.value}</span>
          {shared ? <span>Share</span> : null}
          {columns.rate ? <span>{columns.rate}</span> : null}
          {columns.second ? <span>{columns.second}</span> : null}
        </div>
      ) : null}
      <ul class={cls}>
        {shown.map((item, n) => {
          const { value, second } = item;
          const text =
            value === null ? "" : (item.text ?? (item.unit ? `${grouped(value)} ${item.unit(value)}` : grouped(value)));
          const filter = item.filter;
          const pressed =
            !!filter && active.filters.some((f) => f.dimension === filter.dimension && sameKeys(f.keys, filter.keys));
          const name = item.name ?? filter?.keys[0];
          const label =
            onFilter && filter ? (
              <>
                <button
                  type="button"
                  class="ledger-pick"
                  aria-pressed={pressed}
                  title={pressed ? `Remove the filter ${name}` : `Show only ${name}`}
                  onClick={() => (pressed ? active.onRemove?.(filter.dimension) : onFilter(filter))}
                >
                  {item.label}
                </button>
                {pressed ? <Check /> : null}
              </>
            ) : (
              item.label
            );
          return (
            <li
              class={`ledger-row${second ? " ledger-row--second" : ""}${pressed ? " ledger-row--pressed" : ""}`}
              key={item.id}
            >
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
                <span class="ledger-share ledger-second" role="img" title={second.label} aria-label={second.label}>
                  {second.text}
                </span>
              ) : second ? (
                <span class="ledger-share ledger-second">{second.text}</span>
              ) : null}
              {value !== null && (
                <span class="ledger-bar" style={`width:${barWidth(value, max)}%`} aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
