import { useCallback, useEffect, useState } from "preact/hooks";
import { type Auth, createAuth, type Identity } from "../lib/shared.ts";

export type AuthState = {
  ready: boolean;
  signedIn: boolean;
  principal: string | null;
  identity: Identity | null;
  busy: boolean;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  // The text of the last failed sign-in or sign-out, "" when none.
  error?: string;
};

// One createAuth() per page, shared by every useAuth() call.
let shared: Promise<Auth> | null = null;
function pageAuth(): Promise<Auth> {
  if (!shared) {
    shared = createAuth();
    shared.catch(() => {
      shared = null;
    });
  }
  return shared;
}

type Snapshot = { ready: boolean; signedIn: boolean; principal: string | null; identity: Identity | null };
const take = (auth: Auth): Snapshot => ({
  ready: true,
  signedIn: auth.isAuthenticated(),
  principal: auth.principal(),
  identity: auth.identity(),
});

export function useAuth(): AuthState {
  const [snap, setSnap] = useState<Snapshot>({ ready: false, signedIn: false, principal: null, identity: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    pageAuth().then(
      (auth) => live && setSnap(take(auth)),
      // Internet Identity is unreachable: the page stays signed out.
      () => live && setSnap({ ready: true, signedIn: false, principal: null, identity: null }),
    );
    return () => {
      live = false;
    };
  }, []);

  const run = useCallback(async (action: (auth: Auth) => Promise<void>, failure: string) => {
    setBusy(true);
    setError("");
    try {
      const auth = await pageAuth();
      await action(auth);
      setSnap(take(auth));
    } catch {
      setError(failure);
    }
    setBusy(false);
  }, []);

  return {
    ...snap,
    busy,
    error,
    signIn: () => run((auth) => auth.login(), "Sign-in failed or was cancelled."),
    signOut: () => run((auth) => auth.logout(), "Sign-out failed."),
  };
}
