// The install snippet and the owner command of the site page. Pure: no DOM.
import { isCanisterId } from "./canister-id.ts";

export const RETENTION_DAYS = 396;
export const POLL_MS = 5000;

export type PageLocation = { protocol?: string; host?: string } | null | undefined;

export function ownerCommand(canisterId: string | null | undefined, principal: string | null): string {
  return `icp canister call -e ic ${canisterId} add_owner '(principal "${principal}")'`;
}

// The analytics canister's URL for the tracker's beacons. When the dashboard is
// served from a canister subdomain, the analytics canister lives on the same
// gateway; anywhere else (custom domains, bare localhost) use icp.net.
export function canisterUrl(location: PageLocation, canisterId: string | null | undefined): string {
  const fallback = `https://${canisterId}.icp.net`;
  const protocol = location?.protocol;
  const host = location?.host;
  if (typeof protocol !== "string" || typeof host !== "string") return fallback;
  const dot = host.indexOf(".");
  if (dot < 0 || !isCanisterId(host.slice(0, dot))) return fallback;
  return `${protocol}//${canisterId}${host.slice(dot)}`;
}

export function installSnippet({
  site,
  canisterId,
  trackerUrl,
  location,
}: {
  site: string;
  canisterId?: string | null;
  trackerUrl?: string;
  location?: PageLocation;
}): string {
  return `<script defer src="${trackerUrl}" data-site-id="${site}" data-canister-url="${canisterUrl(location, canisterId)}"></script>`;
}

export function hasData(
  stats: { total?: { views?: number }; days?: readonly unknown[]; events?: readonly unknown[] } | null | undefined,
): boolean {
  if (!stats) return false;
  return (stats.total?.views ?? 0) > 0 || (stats.days?.length ?? 0) > 0 || (stats.events?.length ?? 0) > 0;
}
