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
  onClear?: () => void;
}>({ filters: [] });

const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k) => b.includes(k));

const CHECK = (
  <svg class="ledger-check" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="1.75" />
  </svg>
);

export const EMPTY_TEXT = "No visitors in this period.";
// The rows of a list in a panel, at most. A narrow screen shows fewer, by a rule in ledger.css.
export const PANEL_ROWS = 9;
// The rows that a panel shows at each width.
export const NARROW_ROWS = 6;

// Below this percent of the name column a bar ends behind the first letters of its label.
const SHORT_BAR = 12;

// The rows that a panel keeps room for before the first answer.
export const FRAME_ROWS = 6;
// The least room of a panel with data: the empty text or a note fits.
const LEAST_ROWS = 3;

// The room that a panel needs: the longest list of its tabs, between the least room and the most rows.
export const rowsNeeded = (...lists: { length: number }[]) =>
  Math.min(PANEL_ROWS, Math.max(LEAST_ROWS, ...lists.map((list) => list.length)));

export function Empty() {
  const { filters, onClear } = useContext(ActiveFilters);
  return (
    <p class="panel-empty ledger-empty">
      {EMPTY_TEXT}
      {filters.length > 0 && onClear && (
        <button type="button" class="ledger-clear" onClick={onClear}>
          Clear the filters
        </button>
      )}
    </p>
  );
}

export function RuledRows({ count }: { count: number }) {
  return (
    <ul class="ledger-rows ledger-rows--frame" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li class="ledger-row" key={i} />
      ))}
    </ul>
  );
}

// The ledger rows: label, value, share and rate. The bar fills the name column behind the label. No items: the empty text.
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
  const { items, limit, shared = true, fixedMax, rates, onFilter, columns } = props;
  const active = useContext(ActiveFilters);
  if (!items.length) return <Empty />;
  const vals = items.map((i) => i.value ?? 0);
  const pct = shares(vals);
  const shown = items.slice(0, limit);
  const max = fixedMax ?? Math.max(0, ...vals.slice(0, limit));
  const cls = `ledger-rows${shared ? "" : " ledger-rows--plain"}${rates ? " ledger-rows--rates" : ""}`;
  return (
    <>
      {columns && (
        <div
          class={`ledger-colhead${shared ? "" : " ledger-colhead--plain"}${columns.second ? " ledger-colhead--second" : ""}`}
          aria-hidden="true"
        >
          {[columns.name, columns.value, shared && "Share", columns.rate, columns.second].map(
            (h) => h && <span>{h}</span>,
          )}
        </div>
      )}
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
                  title={`${pressed ? "Remove the filter" : "Show only"} ${name}`}
                  onClick={() => (pressed ? active.onRemove?.(filter.dimension) : onFilter(filter))}
                >
                  {item.label}
                </button>
                {pressed && CHECK}
              </>
            ) : (
              item.label
            );
          const rateLabel = item.rate && `${item.rate} of visitors`;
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
              {shared && <span class="ledger-share">{pct[n]}%</span>}
              {rateLabel && (
                <span class="ledger-share" role="img" title={rateLabel} aria-label={rateLabel}>
                  {item.rate}
                </span>
              )}
              {second && (
                <span
                  class="ledger-share ledger-second"
                  {...(second.label ? { role: "img", title: second.label, "aria-label": second.label } : null)}
                >
                  {second.text}
                </span>
              )}
              {value !== null && (
                <span
                  class={barWidth(value, max) < SHORT_BAR ? "ledger-bar ledger-bar--short" : "ledger-bar"}
                  style={`width:${barWidth(value, max)}%`}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
