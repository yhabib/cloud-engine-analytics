import { FILTER_DAYS_NOTICE, FILTER_PARTIAL_NOTICE, filterLabel } from "../lib/filters.ts";
import type { SiteActions, SiteState } from "./types.ts";

// The active filters as chips, with the notices that go with filtered numbers.
export function FilterBar(props: { state: SiteState; actions: SiteActions }) {
  const { state, actions } = props;
  if (state.filters.length === 0 || state.range === "realtime") return null;
  const info = state.filterInfo;
  return (
    <section class="filter-bar" aria-label="Filters">
      <ul class="filter-bar__list">
        {state.filters.map((filter) => {
          const { dimension, key } = filterLabel(filter);
          return (
            <li class="filter-chip" key={filter.dimension}>
              <span class="filter-chip__dimension">{dimension}</span>
              <span class="filter-chip__key">{key}</span>
              <button
                type="button"
                class="filter-chip__remove"
                aria-label={`Remove filter ${dimension} ${key}`}
                onClick={() => actions.removeFilter(filter.dimension)}
              >
                <span aria-hidden="true">×</span>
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
