import { settingsPath, sitePath } from "./shared.ts";

export const ADD_SITE_HASH = "#add-site";

// The canister query parameter of the current URL, or null.
export function canisterParam(search: string): string | null {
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
