import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { isHistoryStep } from "../lib/history.ts";
import type { FullClient } from "../lib/shared.ts";
import { createSiteStore } from "./store.ts";
import type { SiteActions, SiteState } from "./types.ts";

function openStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useSite(opts: {
  client: FullClient | null;
  site: string;
  canister: string | null;
  signedIn: boolean;
}): { state: SiteState; actions: SiteActions } {
  const { client, site, canister, signedIn } = opts;
  // Back and Forward change the address: a new store then reads it again. A change of the hash alone does not count.
  const [visit, setVisit] = useState(0);
  const shown = useRef(window.location.search);
  useEffect(() => {
    const onPop = () => {
      if (window.location.search === shown.current) return;
      shown.current = window.location.search;
      setVisit((n) => n + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const store = useMemo(
    () =>
      createSiteStore({
        client,
        site,
        canister,
        signedIn,
        search: () => window.location.search,
        setUrl: (url) => {
          if (isHistoryStep(window.location.search, url)) window.history.pushState(null, "", url);
          else window.history.replaceState(null, "", url);
          shown.current = window.location.search;
        },
        navigate: (url) => window.location.assign(url),
        isVisible: () => document.visibilityState === "visible",
        storage: openStorage(),
      }),
    [client, site, canister, signedIn, visit],
  );

  // The state of this store, also in the first draw after a change of the identity.
  const [, draw] = useState(0);

  useEffect(() => {
    const unsubscribe = store.subscribe(() => draw((n) => n + 1));
    void store.start();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void store.refreshLive();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribe();
      store.dispose();
    };
  }, [store]);

  return { state: store.getState(), actions: store.actions };
}
