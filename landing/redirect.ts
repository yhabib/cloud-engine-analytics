import { sitePath } from "@cloud-engine-analytics/shared/routes.ts";
import { RANGES } from "@cloud-engine-analytics/shared/range.ts";
import { METRICS } from "@cloud-engine-analytics/shared/metrics.ts";

const SITE_RE = /^[a-z0-9-]{1,64}$/;

export function legacyTarget(appUrl: string, pathname: string, search: string | null | undefined): string | null {
  if (pathname === "/settings.html") return `${appUrl}/settings/`;
  if (pathname !== "/dashboard.html") return null;
  const params = new URLSearchParams(String(search ?? ""));
  const site = params.get("site");
  const range = params.get("range");
  const metric = params.get("metric");
  if (site === null || !SITE_RE.test(site)) return appUrl + sitePath(null);
  return (
    appUrl +
    sitePath(site, {
      range: range !== null && RANGES.some((r) => r.id === range) ? range : undefined,
      metric: metric !== null && METRICS.some((m) => m.id === metric) ? metric : undefined,
    })
  );
}

if (typeof document !== "undefined" && typeof location !== "undefined") {
  const meta = document.querySelector('meta[name="app-url"]');
  const appUrl = (meta?.getAttribute("content") ?? "").trim();
  if (appUrl) {
    const target = legacyTarget(appUrl, location.pathname, location.search);
    if (target) location.replace(target);
  }
}
