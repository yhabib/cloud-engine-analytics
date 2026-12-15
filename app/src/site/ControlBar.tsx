import type { ComponentChildren } from "preact";
import type { FilterDimension } from "../lib/shared.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { CUSTOM_RANGE, NOTE_RANGE, RANGES } from "../lib/shared.ts";
import { FilterBar } from "./FilterBar.tsx";
import type { SiteActions, SiteState } from "./types.ts";

// The sticky bar under the sentence: the period, the comparison, the filter and the live count.
export function ControlBar(props: {
  state: SiteState;
  actions: SiteActions;
  // Opens the custom range dialog.
  onCustom: () => void;
  // Right after the period, in the same track.
  compare?: ComponentChildren;
  // Opens the filter menu under the button.
  onFilter: (anchor: HTMLElement, dimension: FilterDimension | null) => void;
  // The live count, pushed to the end of the row.
  live?: ComponentChildren;
}) {
  const { state, actions, onCustom, compare, onFilter, live } = props;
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

  return (
    <>
      <div class="bar-sentinel" ref={sentinel} />
      <div class={stuck ? "bar is-stuck" : "bar"}>
        <div class="dash-wrap">
          <div class="bar-in">
            <div class="period">
              {/* biome-ignore lint/a11y/useSemanticElements: a styled segment, not a fieldset */}
              <div class="seg" role="group" aria-label="Period">
                {RANGES.map((r) => (
                  <button
                    type="button"
                    aria-pressed={state.range === r.id}
                    title={`${r.label} (${r.key})`}
                    onClick={() => actions.selectRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={state.range === CUSTOM_RANGE.id || state.range === NOTE_RANGE}
                  onClick={onCustom}
                >
                  Custom…
                </button>
              </div>
              {compare}
            </div>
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
                Filter
              </button>
            )}
            {live}
          </div>
          <FilterBar state={state} actions={actions} onOpen={onFilter} />
        </div>
      </div>
    </>
  );
}
