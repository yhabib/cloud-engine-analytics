import { legacySitesTarget } from "../lib/shared.ts";

export function legacyRedirect(loc: Pick<Location, "pathname" | "search" | "hash">): string | null {
  if (loc.pathname === "/sites" || loc.pathname.startsWith("/sites/")) {
    return legacySitesTarget(loc.pathname, loc.search) + loc.hash;
  }
  return null;
}
