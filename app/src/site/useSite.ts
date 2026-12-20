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

  const [state, setState] = useState<SiteState>(() => store.getState());

  useEffect(() => {
    setState(store.getState());
    const unsubscribe = store.subscribe(() => setState(store.getState()));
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

  return { state, actions: store.actions };
}
