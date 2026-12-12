import { useCallback, useEffect, useState } from "preact/hooks";
import type { CanisterResources } from "../lib/canister-status.ts";
import { errorMessage } from "../lib/errors.ts";
import { type AllSummary, overviewRange, type SiteSummary, summarize } from "../lib/overview.ts";
import type { FullClient } from "../lib/shared.ts";

export type OverviewState =
  | { status: "loading" }
  | { status: "loading-overview"; ids: string[]; owner: boolean }
  | {
      status: "ready";
      sites: SiteSummary[];
      all: AllSummary;
      owner: boolean;
      toHour: number;
      resources: CanisterResources | null;
      geoVersion: string | null;
      // Site id → host of its first origin; empty unless the caller owns the sites.
      hosts: Record<string, string>;
    }
  | { status: "empty-owner" }
  | { status: "empty-guest" }
  | { status: "not-owner" }
  | { status: "error"; error: string };

// The host of the first origin that parses, or null.
export function hostOf(origins: readonly string[]): string | null {
  return URL.parse(origins[0] ?? "")?.host || null;
}

export function useOverview(client: FullClient | null, signedIn: boolean): { state: OverviewState; retry: () => void } {
  const [state, setState] = useState<OverviewState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    setState({ status: "loading" });

    (async () => {
      let ids: string[];
      let owner = false;
      const hosts = new Map<string, string>();
      try {
        if (signedIn) {
          const listed = await client.listSites();
          if (cancelled) return;
          ids = listed.map((s) => s.id);
          for (const { id, origins } of listed) {
            const host = hostOf(origins);
            if (host) hosts.set(id, host);
          }
          owner = true;
        } else {
          ids = await client.listPublicSites();
          if (cancelled) return;
        }
      } catch (error) {
        if (cancelled) return;
        const raw = String((error && (error as { message?: unknown }).message) || error || "");
        if (signedIn && /not an owner/i.test(raw)) {
          // A viewer is not an owner, but the overview lists the sites the caller may read.
          try {
            const { fromHour, toHour } = overviewRange(Date.now());
            const entries = await client.overview(fromHour, toHour);
            if (cancelled) return;
            if (entries.length === 0) {
              setState({ status: "not-owner" });
            } else {
              const summary = summarize(entries, toHour);
              setState({
                status: "ready",
                sites: summary.sites,
                all: summary.all,
                owner: false,
                toHour,
                resources: null,
                geoVersion: null,
                hosts: {},
              });
            }
          } catch (overviewError) {
            if (cancelled) return;
            setState({ status: "error", error: errorMessage(overviewError) });
          }
        } else {
          setState({ status: "error", error: errorMessage(error) });
        }
        return;
      }

      if (ids.length === 0) {
        setState(signedIn ? { status: "empty-owner" } : { status: "empty-guest" });
        return;
      }

      setState({ status: "loading-overview", ids, owner });

      try {
        const { fromHour, toHour } = overviewRange(Date.now());
        // Only an owner reaches this path signed in; a failed resources call just drops the block.
        const resourcesPromise: Promise<CanisterResources | null> =
          owner && typeof client.resources === "function"
            ? Promise.resolve()
                .then(() => client.resources())
                .then(
                  (r) => r ?? null,
                  () => null,
                )
            : Promise.resolve(null);
        // A failed geoInfo call gives no geo state (null).
        const geoPromise: Promise<string | null> =
          owner && typeof client.geoInfo === "function"
            ? Promise.resolve()
                .then(() => client.geoInfo())
                .then(
                  (g) => (typeof g?.version === "string" ? g.version : null),
                  () => null,
                )
            : Promise.resolve(null);
        const [entries, resources, geoVersion] = await Promise.all([
          client.overview(fromHour, toHour),
          resourcesPromise,
          geoPromise,
        ]);
        if (cancelled) return;
        const summary = summarize(entries, toHour);
        const sites = summary.sites.map((site) => ({ ...site, host: hosts.get(site.site) }));
        setState({
          status: "ready",
          sites,
          all: summary.all,
          owner,
          toHour,
          resources,
          geoVersion,
          hosts: Object.fromEntries(hosts),
        });
      } catch (error) {
        if (cancelled) return;
        setState({ status: "error", error: errorMessage(error) });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [client, signedIn, attempt]);

  return { state, retry };
}
