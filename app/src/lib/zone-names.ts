// The list of IANA zone names for the settings page, from Intl only.

/** Supported zones plus "UTC", without duplicates, sorted, "UTC" first. */
export function zoneNames(): string[] {
  const set = new Set<string>(Intl.supportedValuesOf("timeZone"));
  set.delete("UTC");
  return ["UTC", ...[...set].sort()];
}

/** The browser's zone, or "UTC" when it is unknown. */
export function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Case-insensitive match; a space in the query also matches "_" and "/". */
export function searchZones(names: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (q === "") return names;
  const norm = (s: string) => s.toLowerCase().replace(/[_/]/g, " ");
  const nq = q.replace(/[_/]/g, " ");
  return names.filter((n) => n.toLowerCase().includes(q) || norm(n).includes(nq));
}
