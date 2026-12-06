const SITE_ID = /^[a-z0-9-]{1,64}$/;

export type Route =
  | { name: "sites" }
  | { name: "site"; site: string }
  | { name: "legacy"; to: string }
  | { name: "unknown" };

const validId = (v: string | null | undefined): string | null => (v != null && SITE_ID.test(v) ? v : null);

/** Where an old `/sites...` address goes. */
export function legacySitesTarget(pathname: string, search: string): string {
  const q = new URLSearchParams(search);
  const m = /^\/sites\/([^/]+)\/?$/.exec(pathname);
  const site = (m && validId(m[1])) || validId(q.get("id")) || validId(q.get("site"));
  q.delete("id");
  q.delete("site");
  const rest = q.toString();
  if (site) return `/site/?id=${site}${rest ? `&${rest}` : ""}`;
  return rest ? `/?${rest}` : "/";
}

export function parseRoute(pathname: string, search = ""): Route {
  if (pathname === "/" || pathname === "/index.html") return { name: "sites" };
  if (pathname === "/site" || pathname === "/site/" || pathname === "/site/index.html") {
    const id = validId(new URLSearchParams(search).get("id"));
    return id ? { name: "site", site: id } : { name: "unknown" };
  }
  if (
    pathname === "/sites" ||
    pathname === "/sites/" ||
    pathname === "/sites/index.html" ||
    /^\/sites\/[^/]+\/?$/.test(pathname)
  ) {
    return { name: "legacy", to: legacySitesTarget(pathname, search) };
  }
  return { name: "unknown" };
}

export type SitePathOptions = {
  canister?: string;
  range?: string;
  from?: string;
  to?: string;
  metric?: string;
  tz?: string;
  day?: number | null;
};

export function sitePath(
  site: string | null | undefined,
  { canister, range, from, to, metric, tz, day }: SitePathOptions = {},
): string {
  const base = site == null ? "/" : "/site/";
  const q = new URLSearchParams();
  if (site != null) q.set("id", site);
  if (canister) q.set("canister", canister);
  if (range) q.set("range", range);
  if (range === "custom" && from && to) {
    q.set("from", from);
    q.set("to", to);
  }
  if (metric) q.set("metric", metric);
  if (tz === "utc") q.set("tz", "utc");
  if (day != null) q.set("day", String(day));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

export function settingsPath(canister?: string | null): string {
  return canister ? `/settings/?canister=${encodeURIComponent(canister)}` : "/settings/";
}

/** The link of the note view. */
export function noteHref(site: string, day: number, { canister }: { canister?: string } = {}): string {
  return sitePath(site, { canister, range: "note", day });
}
