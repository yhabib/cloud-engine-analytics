import { useCallback, useEffect, useState } from "preact/hooks";
import type { CanisterResources } from "../lib/canister-status.ts";
import { errorMessage } from "../lib/errors.ts";
import { type AllSummary, overviewRange, type SiteSummary, summarize } from "../lib/overview.ts";
import { loadHasOwner, ownerCheck, setNoAccessHint } from "../lib/owner-check.ts";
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
      // The overview and the resources need no answer of the list: all go out at the same time.
      const { fromHour, toHour } = overviewRange(Date.now());
      const overviewPromise = Promise.resolve().then(() => client.overview(fromHour, toHour));
      overviewPromise.catch(() => {});
      // Only an owner gets the resources; a failed call just drops the block.
      const resourcesPromise: Promise<CanisterResources | null> =
        signedIn && typeof client.resources === "function"
          ? Promise.resolve()
              .then(() => client.resources())
              .then(
                (r) => r ?? null,
                () => null,
              )
          : Promise.resolve(null);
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
            // The owner block and the viewer note need to know if an owner exists, so they come in one step.
            const [entries] = await Promise.all([overviewPromise, loadHasOwner(client)]);
            if (cancelled) return;
            if (entries.length === 0) {
              setNoAccessHint(ownerCheck.hasOwner);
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
        // No site shows: the page says if the dashboard is new. A page that shows public sites does not ask.
        if (!signedIn) await loadHasOwner(client);
        if (cancelled) return;
        setState(signedIn ? { status: "empty-owner" } : { status: "empty-guest" });
        return;
      }

      setState({ status: "loading-overview", ids, owner });

      try {
        const [entries, resources] = await Promise.all([overviewPromise, resourcesPromise]);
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
