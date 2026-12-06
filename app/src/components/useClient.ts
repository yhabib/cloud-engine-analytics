import { useMemo } from "preact/hooks";
import { pageCanisterId } from "../lib/canister-id.ts";
import { watchClient } from "../lib/session.ts";
import { createClient, type FullClient } from "../lib/shared.ts";
import { type AuthState, checkSession } from "./useAuth.ts";

// The client of the page canister, for the identity of the auth. null until auth is ready, or without a canister ID.
export function useClient(auth: AuthState): FullClient | null {
  const { ready, identity } = auth;
  return useMemo(() => {
    const canisterId = pageCanisterId();
    if (!ready || !canisterId) return null;
    const client = createClient({ canisterId, identity: identity ?? undefined });
    return watchClient(client, (error) => void checkSession(error));
  }, [ready, identity]);
}
