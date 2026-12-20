import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Menu } from "../components/Menu.tsx";
import type { FilterDimension } from "../lib/shared.ts";
import { CUSTOM_RANGE, NOTE_RANGE, RANGES } from "../lib/shared.ts";
import { FilterBar } from "./FilterBar.tsx";
import type { SiteActions, SiteState } from "./types.ts";

// Realtime is not a period: the live count opens it.
const PERIODS = RANGES.filter((r) => r.id !== "realtime");

// The sticky row above the numbers: the period and the comparison at the left, the live count, the filter and the share slot at the right.
export function ControlBar(props: {
  state: SiteState;
  actions: SiteActions;
  // Opens the custom range dialog.
  onCustom: () => void;
  // Right after the period, in the same track.
  compare?: ComponentChildren;
  // Opens the filter menu under the button.
  onFilter: (anchor: HTMLElement, dimension: FilterDimension | null) => void;
  live?: ComponentChildren;
  // The last control of the row.
  share?: ComponentChildren;
}) {
  const { state, actions, onCustom, compare, onFilter, live, share } = props;
  const sentinel = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  // The bar is stuck when the sentinel above it has scrolled out at the top.
  useEffect(() => {
    const el = sentinel.current as HTMLElement;
    const io = new IntersectionObserver(([entry]) => {
      setStuck(entry.boundingClientRect.top < 0);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const custom = state.range === CUSTOM_RANGE.id || state.range === NOTE_RANGE;
  const current = custom ? "Custom" : (RANGES.find((r) => r.id === state.range)?.short ?? "Period");
  const items = [
    ...PERIODS.map((r) => ({
      value: r.id,
      label: r.short,
      key: r.key,
      group: r.group,
      checked: state.range === r.id,
    })),
    { value: CUSTOM_RANGE.id, label: "Custom", key: CUSTOM_RANGE.key, group: CUSTOM_RANGE.group, checked: custom },
  ];

  return (
    <>
      <div class="bar-sentinel" ref={sentinel} />
      <div class={stuck ? "bar is-stuck" : "bar"}>
        <div class="dash-wrap">
          <div class="bar-in">
            <div class="period">
              {/* biome-ignore lint/a11y/useSemanticElements: a styled segment, not a fieldset */}
              <div class="seg" role="group" aria-label="Period">
                {PERIODS.map((r) => (
                  <button
                    type="button"
                    aria-pressed={state.range === r.id}
                    title={`${r.label} (${r.key})`}
                    onClick={() => actions.selectRange(r.id)}
                  >
                    {r.short}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={custom}
                  title={`Custom range (${CUSTOM_RANGE.key})`}
                  onClick={onCustom}
                >
                  Custom
                </button>
              </div>
              {/* The same choice as one button, for a narrow screen. */}
              <span class="period-pick">
                <Menu
                  triggerClass="period-btn"
                  label="Period"
                  items={items}
                  onPick={(value) => (value === CUSTOM_RANGE.id ? onCustom() : actions.selectRange(value))}
                >
                  {current}
                </Menu>
              </span>
              {compare}
            </div>
            <div class="bar-tools">
              {live}
              {state.range !== "realtime" && (
                <button
                  type="button"
                  class="tool-btn"
                  aria-haspopup="dialog"
                  title="Add a filter (F)"
                  disabled={state.stats === null}
                  onClick={(e) => onFilter(e.currentTarget, null)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <path d="M2.500 4h11M4.500 8h7M6.500 12h3" />
                  </svg>
                  <span class="tool-btn-text">Filter</span>
                </button>
              )}
              {share}
            </div>
          </div>
          <FilterBar state={state} actions={actions} onOpen={onFilter} />
        </div>
      </div>
    </>
  );
}
