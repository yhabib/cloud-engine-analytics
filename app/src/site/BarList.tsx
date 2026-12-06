import type { ComponentChildren } from "preact";
import { barWidth, grouped, shares } from "../lib/ledger.ts";

export type BarItem = {
  id: string;
  label: ComponentChildren;
  value: number;
  keyClass?: string;
  // Shown instead of the grouped value.
  text?: string;
  unit?: (n: number) => string;
  rate?: string;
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
}) {
  const { items, limit, shared = true, fixedMax, rates = false } = props;
  if (!items.length) return <Empty />;
  const pct = shares(items.map((i) => i.value));
  const shown = items.slice(0, limit);
  const max = fixedMax ?? Math.max(0, ...shown.map((i) => i.value));
  const cls = (shared ? "ledger-rows" : "ledger-rows ledger-rows--plain") + (rates ? " ledger-rows--rates" : "");
  return (
    <ul class={cls}>
      {shown.map((item, n) => {
        const text = item.text ?? (item.unit ? `${grouped(item.value)} ${item.unit(item.value)}` : grouped(item.value));
        return (
          <li class="ledger-row" key={item.id}>
            <span class={item.keyClass ? `ledger-key ${item.keyClass}` : "ledger-key"}>{item.label}</span>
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
            <span class="ledger-bar" style={`width:${barWidth(item.value, max)}%`} aria-hidden="true" />
          </li>
        );
      })}
    </ul>
  );
}
