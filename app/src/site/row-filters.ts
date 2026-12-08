import type { Filter, FilterDimension } from "../lib/shared.ts";
import { zonesOfCountry } from "../lib/countries.ts";
import type { Row } from "../lib/shared.ts";

// The filter a row adds: one filter, one key, the raw row key.
export function keyFilter(dimension: FilterDimension, key: string): Filter {
  return { dimension, keys: [key] };
}

// The filter of a country row: its time zones, most visitors first. None for Unknown or a country without zone.
export function countryFilter(code: string, timeZones: readonly Row[] | null | undefined): Filter | undefined {
  if (!code) return undefined;
  const keys = zonesOfCountry(code, timeZones);
  return keys.length ? { dimension: "timeZone", keys } : undefined;
}
