import { outsideLinkAttrs } from "../lib/outside-link.ts";
import type { FullClient } from "../lib/shared.ts";
import { useGeoVersion } from "../site/useGeoVersion.ts";

const DB_IP_URL = "https://db-ip.com";

// The credit the DB-IP data asks for. Shows only while the engine has an IP table.
export function Attribution({ client }: { client: FullClient | null }) {
  if (!useGeoVersion(client)) return null;
  return (
    <a class="attribution" href={DB_IP_URL} {...outsideLinkAttrs(DB_IP_URL)}>
      IP Geolocation by DB-IP
    </a>
  );
}
