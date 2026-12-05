// Settings page logic without any DOM: dependencies come in, `render(state)` goes out.
// `sections` is a list of { root, mount }; the controller only empties a root with
// replaceChildren() and toggles root.hidden.

import type {
  Controller,
  ControllerDeps,
  ControllerState,
  SectionContext,
  Section,
  Site,
  SettingsAuth,
  SettingsClient,
} from "./types.ts";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";
const SIGN_IN = "Sign in with Internet Identity as an owner to manage your sites.";

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : (error as { message?: unknown } | null)?.message;
  return String(message || error || "Something went wrong.");
}

export function createController({
  createClient,
  createAuth,
  canisterId = null,
  sections,
  render,
}: ControllerDeps): Controller {
  let auth: SettingsAuth | null = null;
  let seq = 0;
  let listeners = new Set<(sites: Site[]) => void>();
  let state: ControllerState = {
    gate: "",
    retry: false,
    signedIn: false,
    principal: null,
    busy: true,
    message: "",
    notOwner: null,
    signIn: false,
  };

  const emit = (patch: Partial<ControllerState> = {}): void => {
    state = { ...state, ...patch };
    render({ ...state });
  };

  function clearSections(): void {
    listeners = new Set();
    for (const s of sections) {
      if (typeof s.root.replaceChildren === "function") s.root.replaceChildren();
      s.root.hidden = true;
    }
  }

  async function start(): Promise<void> {
    const id = ++seq;
    clearSections();
    state = { ...state, message: "" };
    if (!canisterId) {
      emit({
        gate: NO_CANISTER,
        retry: false,
        signIn: false,
        signedIn: false,
        principal: null,
        busy: false,
        notOwner: null,
      });
      return;
    }
    emit({ gate: "", retry: false, signIn: false, busy: true, notOwner: null });
    try {
      if (!auth) auth = await createAuth();
      if (id !== seq) return;
      if (!auth.isAuthenticated()) {
        emit({
          gate: SIGN_IN,
          retry: false,
          signIn: true,
          signedIn: false,
          principal: null,
          busy: false,
          notOwner: null,
        });
        return;
      }
      const principal = auth.principal();
      emit({ signedIn: true, principal });
      const client: SettingsClient = createClient({ canisterId, identity: auth.identity() });
      let sites: Site[] = await client.listSites();
      if (id !== seq) return;
      const ctx: SectionContext = {
        client,
        principal,
        sites: () => sites,
        async refreshSites(): Promise<Site[]> {
          const next = await client.listSites();
          if (id !== seq) return next;
          sites = next;
          for (const l of [...listeners]) l(sites);
          return sites;
        },
        onSites(listener: (sites: Site[]) => void): () => void {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        notify(text: string): void {
          if (id === seq) emit({ message: String(text ?? "") });
        },
        restart,
      };
      emit({ gate: "", retry: false, signIn: false, busy: false, notOwner: null });
      for (const s of sections) {
        if (typeof s.root.replaceChildren === "function") s.root.replaceChildren();
        s.root.hidden = false;
        s.mount(s.root, ctx);
      }
    } catch (error) {
      if (id !== seq) return;
      const text = errorText(error);
      if (state.signedIn && /not an owner/i.test(text)) {
        emit({
          gate: "",
          retry: false,
          signIn: false,
          busy: false,
          notOwner: { principal: state.principal, canisterId },
        });
        return;
      }
      emit({ gate: text, retry: true, signIn: false, busy: false, notOwner: null });
    }
  }

  function restart(): Promise<void> {
    return start();
  }

  return {
    start,
    restart,
    retry: restart,
    async signIn(): Promise<void> {
      try {
        if (!auth) auth = await createAuth();
        await auth.login();
      } catch {
        emit({ message: "Sign-in failed or was cancelled." });
        return;
      }
      return start();
    },
    async signOut(): Promise<void> {
      if (!auth) return start();
      try {
        await auth.logout();
      } catch {
        emit({ message: "Sign-out failed." });
        return;
      }
      return start();
    },
  };
}
