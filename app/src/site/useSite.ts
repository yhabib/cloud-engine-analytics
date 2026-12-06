import { useEffect, useMemo, useState } from "preact/hooks";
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

  const store = useMemo(
    () =>
      createSiteStore({
        client,
        site,
        canister,
        signedIn,
        search: () => window.location.search,
        setUrl: (url) => window.history.replaceState(null, "", url),
        navigate: (url) => window.location.assign(url),
        isVisible: () => document.visibilityState === "visible",
        storage: openStorage(),
      }),
    [client, site, canister, signedIn],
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
