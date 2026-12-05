import { legacySitesTarget } from "@cloud-engine-analytics/shared/routes.js";

export function redirectTarget(location) {
  return legacySitesTarget(location.pathname, location.search) + location.hash;
}

if (typeof location !== "undefined") location.replace(redirectTarget(location));
