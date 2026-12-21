import { useCallback, useEffect, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { MemoryWarning } from "../components/MemoryWarning.tsx";
import { Notices } from "../components/Notices.tsx";
import { Footer } from "../components/Footer.tsx";
import { Notice } from "../components/Notice.tsx";
import { OwnerSetup } from "../components/OwnerSetup.tsx";
import { PaletteHost, usePalette } from "../components/PaletteHost.tsx";
import { signedInHint, useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import { loadHasOwner, ownerCheck, setNoAccessHint } from "../lib/owner-check.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import { canisterParam } from "../lib/links.ts";
import type { SiteInfo } from "../lib/shared.ts";
import { errorText } from "../lib/errors.ts";
import { CanisterSection } from "./CanisterSection.tsx";
import { FunnelsSection } from "./FunnelsSection.tsx";
import { GoalsSection } from "./GoalsSection.tsx";
import { InvitesSection } from "./InvitesSection.tsx";
import { OwnersSection } from "./OwnersSection.tsx";
import { SitesSection, type Site } from "./SitesSection.tsx";
import { ViewersSection } from "./ViewersSection.tsx";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";
const SIGN_IN = "Sign in with Internet Identity as an owner to manage your sites.";

type Load =
  | { status: "idle" | "loading" | "not-owner" }
  | { status: "error"; error: string }
  | { status: "ready"; sites: Site[] };

// The first section before the list of sites arrives: the real heading, hint and column heads, and one row that waits.
function SitesFrame() {
  return (
    <section class="settings__section settings__section--frame" aria-hidden="true">
      <h2 class="settings__heading">Sites</h2>
      <div class="card">
        <div class="card__body">
          <p class="field__hint">Anyone with the link can read the stats.</p>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  {["ID", "Origins", "Path patterns", "Time zone", "Public"].map((head) => (
                    <th key={head}>{head}</th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <td key={i}>
                      <span class="wait-block" />
                    </td>
                  ))}
                  {/* The buttons of a row give it its height. */}
                  <td>
                    <span class="button button--secondary button--sm is-waiting">Edit</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SettingsPage() {
  const auth = useAuth();
  const client = useClient(auth);
  const canister = pageCanisterId();
  const [message, setMessage] = useState("");
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const palette = usePalette();
  const [hint] = useState(signedInHint);
  const [ownersVersion, setOwnersVersion] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new sign-in state clears the old message
  useEffect(() => setMessage(""), [auth.signedIn]);

  // attempt: Retry and Check again load the sites once more.
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt only triggers the load
  useEffect(() => {
    if (!client || !auth.signedIn) {
      setLoad({ status: "idle" });
      return;
    }
    let live = true;
    setLoad({ status: "loading" });
    client.listSites().then(
      (sites) => live && setLoad({ status: "ready", sites }),
      async (error) => {
        const text = errorText(error);
        const notOwner = /not an owner/i.test(text);
        // The owner block needs the answer, so it comes in one step.
        if (notOwner) await loadHasOwner(client);
        if (!live) return;
        setLoad(notOwner ? { status: "not-owner" } : { status: "error", error: text });
      },
    );
    return () => {
      live = false;
    };
  }, [client, auth.signedIn, attempt]);

  // A link to a section (/settings/#goals-section) arrives before the sections exist: go there when they do.
  const ready = load.status === "ready";
  useEffect(() => {
    if (ready && /^#[a-z]+-section$/.test(location.hash))
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [ready]);

  const refreshSites = useCallback(async (): Promise<SiteInfo[]> => {
    if (!client) return [];
    const next: Site[] = await client.listSites();
    setLoad((l) => (l.status === "ready" ? { status: "ready", sites: next } : l));
    return next;
  }, [client]);

  // A load that ends in another answer than "not an owner" ends the owner check.
  if (load.status !== "loading" && load.status !== "not-owner") ownerCheck.asked = false;
  // The identity is an owner: the sites page must not show the owner block of an older load.
  if (load.status === "ready") setNoAccessHint(null);
  let gate = null;
  if (!canister) gate = <p>{NO_CANISTER}</p>;
  else if (auth.ready && !auth.signedIn) gate = <Notice text={SIGN_IN} />;
  else if (load.status === "error")
    gate = (
      <>
        <p>{load.error}</p>
        <button type="button" class="button button--secondary" onClick={retry}>
          Retry
        </button>
      </>
    );
  else if (load.status === "not-owner" || (load.status === "loading" && ownerCheck.asked))
    gate = (
      <OwnerSetup
        client={client}
        canisterId={canister}
        principal={auth.principal}
        onRetry={retry}
        checking={load.status === "loading"}
      />
    );

  // The sites are not here yet. A visitor who was signed in at the last visit gets the frame of the first section.
  const waiting = !!canister && !gate && load.status !== "ready" && (auth.ready ? auth.signedIn : hint);

  return (
    <>
      <div class="dash-wrap">
        <AppHeader page="settings" auth={auth} onJump={palette.show} />
        <Notices>
          <MemoryWarning client={client} signedIn={auth.signedIn} />
          <p class="dash-message" id="message" role="status">
            {message || auth.error}
          </p>
        </Notices>
      </div>
      <main class="dash-wrap dash-main settings-main" id="content" tabIndex={-1}>
        <div class="sites-top settings-top">
          <h1 class="sites-title">Settings</h1>
          <span id="principal" title="Your principal">
            {auth.signedIn ? (auth.principal ?? "") : ""}
          </span>
        </div>
        <div id="gate" aria-live="polite">
          {gate}
        </div>
        {waiting && <SitesFrame />}
        {client && load.status === "ready" && (
          <>
            <SitesSection
              client={client}
              sites={load.sites}
              canister={canisterParam(location.search)}
              refreshSites={refreshSites}
              notify={setMessage}
            />
            <GoalsSection client={client} sites={load.sites} />
            <FunnelsSection client={client} sites={load.sites} />
            <InvitesSection
              client={client}
              sites={load.sites}
              canister={canisterParam(location.search)}
              version={ownersVersion}
            />
            <ViewersSection client={client} sites={load.sites} />
            <OwnersSection
              client={client}
              principal={auth.principal}
              notify={setMessage}
              restart={retry}
              onChange={() => setOwnersVersion((n) => n + 1)}
            />
            <CanisterSection client={client} />
          </>
        )}
      </main>
      <Footer client={client} waiting={!!canister && !gate && load.status !== "ready"} />
      <PaletteHost
        open={palette.open}
        onClose={palette.hide}
        page="settings"
        canister={canisterParam(location.search) ?? undefined}
        auth={auth}
        client={client}
      />
    </>
  );
}
