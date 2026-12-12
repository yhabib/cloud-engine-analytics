// The age of the IP country table. Pure: no DOM.

export type GeoTableState = { kind: "none" } | { kind: "fresh"; version: string } | { kind: "stale"; version: string };

/** Months of age after which the table counts as old. */
export const GEO_TABLE_STALE_MONTHS = 2;

/** "" is no table; a YYYY-MM more than 2 months before the current UTC month is stale; anything else is fresh. */
export function geoTableState(version: string, now: Date): GeoTableState {
  if (version === "") return { kind: "none" };
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(version);
  if (!m) return { kind: "fresh", version };
  const between = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 - (Number(m[1]) * 12 + Number(m[2]));
  return between > GEO_TABLE_STALE_MONTHS ? { kind: "stale", version } : { kind: "fresh", version };
}

/** The docs URL without its fragment, plus `#countries-from-ip`. */
export function geoDocsUrl(docs: string): string {
  const i = docs.indexOf("#");
  return `${i === -1 ? docs : docs.slice(0, i)}#countries-from-ip`;
}
