import { legacySitesTarget } from "./lib/shared.ts";

export function redirectTarget(loc: Pick<Location, "pathname" | "search" | "hash">): string {
  return legacySitesTarget(loc.pathname, loc.search) + loc.hash;
}

if (typeof location !== "undefined") location.replace(redirectTarget(location));
