import { type ComponentChildren, createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import { Chevron } from "../components/Menu.tsx";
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

// The order of the keys does not count: the time zones of a country come with the busiest first.
export const sameKeys = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((k) => b.includes(k));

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

// The rows that a panel shows before the first answer: the least height of a panel with data, so a panel only grows.
export const FRAME_ROWS = 3;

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

// The rows of a list that waits for its data: a block where the bar comes, and one where the number comes.
export function RuledRows({ count }: { count: number }) {
  return (
    <ul class="ledger-rows ledger-rows--frame" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li class="ledger-row" key={i} />
      ))}
    </ul>
  );
}

// `name` and `value` are the column heads of the first tab. With no name, the tab has no column heads.
export type FrameTab = { id: string; title: string; short?: string; name?: string; value?: string };

// What a panel keeps of its last view: the height of its body, its rows, the texts of its tabs and the shown tab.
export type PanelShape = { h: number; n: number; tabs: string[]; sel: number };

// Checks a stored shape: another version of the app can have written it.
export function panelShape(raw: unknown): PanelShape | undefined {
  const s = raw as Partial<PanelShape> | null | undefined;
  if (!s || !Array.isArray(s.tabs) || !s.tabs.every((t) => typeof t === "string")) return undefined;
  const [h, n, sel] = [Number(s.h), Number(s.n), Number(s.sel)];
  if (!(h >= 0 && h < 4000 && n >= 0 && sel >= 0 && sel < Math.max(1, s.tabs.length))) return undefined;
  return { h, n: Math.min(Math.floor(n), 40), tabs: s.tabs.slice(0, 12), sel: Math.floor(sel) };
}

// A panel before the first answer: the real title, tabs and column heads, and rows that wait.
// With a `shape`, the panel has the size and the tabs of its last view.
export function PanelFrame(props: {
  title: string;
  name: string;
  tabs: FrameTab[];
  wide?: boolean;
  shape?: PanelShape;
}) {
  const { shape } = props;
  const tabs = shape?.tabs.length
    ? shape.tabs.map((text) => props.tabs.find((t) => (t.short ?? t.title) === text) ?? { id: text, title: text })
    : props.tabs;
  const sel = shape?.sel ?? 0;
  const first: FrameTab = tabs[sel] ?? tabs[0];
  const many = tabs.length > 3;
  return (
    <section class={`panel ledger-section ledger-section--${props.name}`}>
      <div class="panel-head ledger-head">
        <h2 class="panel-title ledger-title">{props.title}</h2>
        <div class={many ? `ledger-tabs ledger-tabs--many${props.wide ? " ledger-tabs--wide" : ""}` : "ledger-tabs"}>
          {tabs.map((tab, i) => (
            <span key={tab.id} class={i === sel ? "ledger-tab is-selected" : "ledger-tab"}>
              {tab.short ?? tab.title}
            </span>
          ))}
        </div>
        {many && (
          <span class={props.wide ? "ledger-tabpick ledger-tabpick--wide" : "ledger-tabpick"}>
            <span class="ledger-tabbtn">
              {first.title}
              <Chevron />
            </span>
          </span>
        )}
      </div>
      <div class="panel-body" style={shape && { minHeight: `${shape.h}px` }}>
        {first.name && (
          <div class="ledger-colhead">
            <span>{first.name}</span>
            <span>{first.value ?? "Visitors"}</span>
            <span>Share</span>
          </div>
        )}
        <RuledRows count={shape ? shape.n : FRAME_ROWS} />
      </div>
    </section>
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
          class={`ledger-colhead${shared ? "" : " ledger-colhead--plain"}${columns.second ? " ledger-colhead--second" : ""}${rates ? " ledger-colhead--rates" : ""}`}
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
