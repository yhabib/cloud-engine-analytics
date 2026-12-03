// Settings page logic without any DOM: dependencies come in, `render(state)` goes out.
// `sections` is a list of { root, mount }; the controller only empties a root with
// replaceChildren() and toggles root.hidden.

const NO_CANISTER = "Add ?canister=<canister-id> to the address to open the settings.";
const SIGN_IN = "Sign in with Internet Identity as an owner to manage your sites.";

function errorText(error) {
  return String((error && error.message) || error || "Something went wrong.");
}

export function createController({ createClient, createAuth, search, sections, render }) {
  const readSearch = typeof search === "function" ? search : () => search;
  let auth = null;
  let seq = 0;
  let listeners = new Set();
  let state = { gate: "", retry: false, signedIn: false, principal: null, busy: true, message: "", notOwner: null, signIn: false };

  const emit = (patch = {}) => {
    state = { ...state, ...patch };
    render({ ...state });
  };

  function clearSections() {
    listeners = new Set();
    for (const s of sections) {
      if (typeof s.root.replaceChildren === "function") s.root.replaceChildren();
      s.root.hidden = true;
    }
  }

  async function start() {
    const id = ++seq;
    clearSections();
    state = { ...state, message: "" };
    const canister = new URLSearchParams(readSearch()).get("canister")?.trim() || "";
    if (!canister) {
      emit({ gate: NO_CANISTER, retry: false, signIn: false, signedIn: false, principal: null, busy: false, notOwner: null });
      return;
    }
    emit({ gate: "", retry: false, signIn: false, busy: true, notOwner: null });
    try {
      if (!auth) auth = await createAuth();
      if (id !== seq) return;
      if (!auth.isAuthenticated()) {
        emit({ gate: SIGN_IN, retry: false, signIn: true, signedIn: false, principal: null, busy: false, notOwner: null });
        return;
      }
      const principal = auth.principal();
      emit({ signedIn: true, principal });
      const client = createClient({ canisterId: canister, identity: auth.identity() });
      let sites = await client.listSites();
      if (id !== seq) return;
      const ctx = {
        client,
        principal,
        sites: () => sites,
        async refreshSites() {
          const next = await client.listSites();
          if (id !== seq) return next;
          sites = next;
          for (const l of [...listeners]) l(sites);
          return sites;
        },
        onSites(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        notify(text) {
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
          notOwner: { principal: state.principal, canisterId: canister },
        });
        return;
      }
      emit({ gate: text, retry: true, signIn: false, busy: false, notOwner: null });
    }
  }

  function restart() {
    return start();
  }

  return {
    start,
    restart,
    retry: restart,
    async signIn() {
      try {
        if (!auth) auth = await createAuth();
        await auth.login();
      } catch {
        emit({ message: "Sign-in failed or was cancelled." });
        return;
      }
      return start();
    },
    async signOut() {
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
