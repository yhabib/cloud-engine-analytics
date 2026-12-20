// Which address changes get their own entry in the browser history. Pure: no DOM.

const STEP_KEYS = new Set(["range", "from", "to", "compare"]);

// The part of a query string that a Back press must be able to undo: the period, the comparison and the filters.
function stepKey(search: string): string {
  return [...new URLSearchParams(search)]
    .filter(([key]) => STEP_KEYS.has(key) || key.startsWith("f."))
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("&");
}

// True when the new address is a step that Back returns from. A metric, a chart view or a zone replaces the entry.
export function isHistoryStep(currentSearch: string, nextUrl: string): boolean {
  const at = nextUrl.indexOf("?");
  return stepKey(currentSearch) !== stepKey(at < 0 ? "" : nextUrl.slice(at));
}
