import { useCallback, useEffect, useState } from "preact/hooks";
import { writeHint } from "../lib/hints.ts";
import { isSessionExpired } from "../lib/session.ts";
import { shapeOwner } from "../lib/shape.ts";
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

// Takes the snapshot and remembers whether the page is signed in.
function update(auth: Auth): Snapshot {
  const snap = take(auth);
  signedInNow = snap.signedIn;
  writeHint("signed-in", snap.signedIn);
  shapeOwner(snap.principal);
  return snap;
}

const SIGNED_OUT: Snapshot = { ready: true, signedIn: false, principal: null, identity: null };

// The setters of the mounted useAuth() hooks.
const mounted = new Set<(snap: Snapshot) => void>();
let signedInNow = false;

// Call after a failed client call (with its error) or when the page may have been idle (without).
// When the session has expired, every mounted hook turns signed out.
export async function checkSession(error?: unknown): Promise<void> {
  let auth: Auth;
  try {
    auth = await pageAuth();
  } catch {
    return;
  }
  if (!signedInNow) return;
  if (auth.isAuthenticated() && !isSessionExpired(error)) return;
  signedInNow = false;
  writeHint("signed-in", false);
  shapeOwner(null);
  try {
    await auth.logout();
  } catch {
    // The page is signed out anyway.
  }
  for (const set of mounted) set(SIGNED_OUT);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkSession();
  });
}

export function useAuth(): AuthState {
  const [snap, setSnap] = useState<Snapshot>({ ready: false, signedIn: false, principal: null, identity: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    mounted.add(setSnap);
    pageAuth().then(
      (auth) => live && setSnap(update(auth)),
      // Internet Identity is unreachable: the page stays signed out.
      () => {
        shapeOwner(null);
        if (live) setSnap(SIGNED_OUT);
      },
    );
    return () => {
      live = false;
      mounted.delete(setSnap);
    };
  }, []);

  const run = useCallback(async (action: (auth: Auth) => Promise<void>, failure: string) => {
    setBusy(true);
    setError("");
    try {
      const auth = await pageAuth();
      await action(auth);
      setSnap(update(auth));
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
