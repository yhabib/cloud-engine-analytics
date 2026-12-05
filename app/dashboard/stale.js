export function isStale(prev, state) {
  return state.loading === true && Boolean(prev?.stats) && prev.stats === state.stats;
}

export const STALE_IDS = Object.freeze(["change", "metrics", "plot", "axis", "chart-caption", "report"]);
export const STALE_CLASS = "is-stale";
