// The install snippet and the owner command of the site page. Pure: no DOM.
import { isCanisterId } from "./canister-id.ts";

export const RETENTION_DAYS = 396;
export const POLL_MS = 5000;

export type PageLocation = { protocol?: string; host?: string } | null | undefined;

export function ownerCommand(canisterId: string | null | undefined, principal: string | null): string {
  return `icp canister call -n ic ${canisterId} add_owner '(principal "${principal}")'`;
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

// The automatic events, in the order of the tag.
const AUTO_EVENTS = ["outbound", "downloads"] as const;
export type AutoEvent = (typeof AUTO_EVENTS)[number];

// auto: the tag uses tracker.auto.js. events: what tracker.auto.js also counts; tracker.js counts no events.
export function installSnippet({
  site,
  canisterId,
  trackerUrl,
  location,
  auto = false,
  events = [],
}: {
  site: string;
  canisterId?: string | null;
  trackerUrl?: string;
  location?: PageLocation;
  auto?: boolean;
  events?: readonly AutoEvent[];
}): string {
  const src = auto ? trackerUrl?.replace(/\/tracker\.js$/, "/tracker.auto.js") : trackerUrl;
  const list = auto ? AUTO_EVENTS.filter((e) => events.includes(e)).join(",") : "";
  const autoEvents = list && ` data-auto-events="${list}"`;
  return `<script defer src="${src}" data-site-id="${site}" data-canister-url="${canisterUrl(location, canisterId)}"${autoEvents}></script>`;
}

export function hasData(
  stats: { total?: { views?: number }; days?: readonly unknown[]; events?: readonly unknown[] } | null | undefined,
): boolean {
  if (!stats) return false;
  return (stats.total?.views ?? 0) > 0 || (stats.days?.length ?? 0) > 0 || (stats.events?.length ?? 0) > 0;
}
