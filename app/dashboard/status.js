import { RANGES, DEFAULT_RANGE } from "@cloud-engine-analytics/shared/range.ts";

// The short text for the visually hidden status line of the report.
export function reportStatus({ kind, site, rangeId, count, query } = {}) {
  if (kind === "loading") return "Loading.";
  if (kind === "report") {
    const range = RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE);
    return `Report for ${site}, ${range.phrase}.`;
  }
  if (kind === "sites") {
    if (count === 0 && String(query ?? "").trim() !== "") return "No site matches your search.";
    return count === 1 ? "1 site." : `${count} sites.`;
  }
  return "";
}
