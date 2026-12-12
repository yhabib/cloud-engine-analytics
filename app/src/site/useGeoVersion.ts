import { useEffect, useState } from "preact/hooks";
import type { FullClient } from "../lib/shared.ts";

const versions = new WeakMap<FullClient, Promise<string>>();

// The version of the IP table, "" while there is none. A failed call counts as no table.
// One call per client, however many parts of the page ask.
export function useGeoVersion(client: FullClient | null): string {
  const [version, setVersion] = useState("");
  useEffect(() => {
    if (!client) return;
    let asked = versions.get(client);
    if (!asked) {
      asked = client.geoInfo().then(
        (info) => info.version,
        () => "",
      );
      versions.set(client, asked);
    }
    void asked.then(setVersion);
  }, [client]);
  return version;
}
