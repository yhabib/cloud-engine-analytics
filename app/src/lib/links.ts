import { QUERY_CANISTER_ALLOWED } from "./canister-id.ts";
import { settingsPath, sitePath } from "./shared.ts";
import { isValidSiteId } from "./validate.ts";

export const ADD_SITE_HASH = "#add-site";
const GOALS_HASH_PREFIX = "#goals-";
const FUNNELS_HASH_PREFIX = "#funnels-";

// The canister query parameter of the current URL, or null. It is null when the parameter is not allowed.
export function canisterParam(search: string, allowed: boolean = QUERY_CANISTER_ALLOWED): string | null {
  if (!allowed) return null;
  return new URLSearchParams(search).get("canister")?.trim() || null;
}

// <origin>/site/?id=<site>[&canister=<id>]
export function shareLink(
  siteId: string,
  { origin = "", canister }: { origin?: string | null; canister?: string | null } = {},
): string {
  const opts = typeof canister === "string" && canister !== "" ? { canister } : undefined;
  return `${origin ?? ""}${sitePath(siteId, opts)}`;
}

// /settings/[?canister=<id>]#add-site
export function addSiteLink(canister?: string | null): string {
  return `${settingsPath(canister)}${ADD_SITE_HASH}`;
}

export function opensAddSite(hash: unknown): boolean {
  return hash === ADD_SITE_HASH;
}

// /settings/[?canister=<id>]#goals-<site>
export function goalsLink(site: string, canister?: string | null): string {
  return `${settingsPath(canister)}${GOALS_HASH_PREFIX}${site}`;
}

export function goalsSiteOfHash(hash: unknown): string | null {
  if (typeof hash !== "string" || !hash.startsWith(GOALS_HASH_PREFIX)) return null;
  const site = hash.slice(GOALS_HASH_PREFIX.length);
  return isValidSiteId(site) ? site : null;
}

// /settings/[?canister=<id>]#funnels-<site>
export function funnelsLink(site: string, canister?: string | null): string {
  return `${settingsPath(canister)}${FUNNELS_HASH_PREFIX}${site}`;
}

export function funnelsSiteOfHash(hash: unknown): string | null {
  if (typeof hash !== "string" || !hash.startsWith(FUNNELS_HASH_PREFIX)) return null;
  const site = hash.slice(FUNNELS_HASH_PREFIX.length);
  return isValidSiteId(site) ? site : null;
}
