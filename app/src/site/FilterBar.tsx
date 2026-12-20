import { FILTER_DAYS_NOTICE, FILTER_PARTIAL_NOTICE, filterLabel } from "../lib/filters.ts";
import type { FilterDimension } from "../lib/shared.ts";
import type { SiteActions, SiteState } from "./types.ts";

// The active filters as chips, with the notices that go with filtered numbers.
export function FilterBar(props: {
  state: SiteState;
  actions: SiteActions;
  onOpen: (anchor: HTMLElement, dimension: FilterDimension) => void;
}) {
  const { state, actions, onOpen } = props;
  if (state.filters.length === 0 || state.range === "realtime") return null;
  const info = state.filterInfo;
  return (
    <section class="filter-bar" aria-label="Filters">
      <ul class="filter-bar__list">
        {state.filters.map((filter) => {
          const { dimension, op, key } = filterLabel(filter);
          return (
            <li class="filter-chip" key={filter.dimension}>
              <button
                type="button"
                class="filter-chip__open"
                title="Change this filter"
                onClick={(e) => onOpen(e.currentTarget, filter.dimension)}
              >
                <em>{dimension}</em>
                <em>{op}</em>
                <b>{key}</b>
              </button>
              <button
                type="button"
                class="filter-chip__remove"
                aria-label={`Remove filter ${dimension}${op === "is" ? "" : ` ${op}`} ${key}`}
                onClick={() => actions.removeFilter(filter.dimension)}
              >
                <svg
                  viewBox="0 0 16 16"
                  width="12"
                  height="12"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
                </svg>
              </button>
            </li>
          );
        })}
        <li class="filter-bar__clear">
          <button type="button" class="filter-bar__clear-button" onClick={() => actions.clearFilters()}>
            Clear all
          </button>
        </li>
      </ul>
      {info?.clipped && <p class="filter-bar__notice">{FILTER_DAYS_NOTICE}</p>}
      {info?.partial && <p class="filter-bar__notice">{FILTER_PARTIAL_NOTICE}</p>}
    </section>
  );
}
