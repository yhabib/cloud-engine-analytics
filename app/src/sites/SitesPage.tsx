import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { Footer } from "../components/Footer.tsx";
import { Menu } from "../components/Menu.tsx";
import { Notice } from "../components/Notice.tsx";
import { useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import { addSiteLink, canisterParam } from "../lib/links.ts";
import { ownerCommand } from "../lib/onboarding.ts";
import { DEFAULT_SORT, filterSites, SORTS, type SortId, sortSites } from "../lib/overview.ts";
import { shortcutOf } from "../lib/shortcuts.ts";
import { CanisterStatus } from "./CanisterStatus.tsx";
import { CreateSite } from "./CreateSite.tsx";
import { AllSitesCard, SiteCard, SitesLoading } from "./SiteCard.tsx";
import { useOverview } from "./useOverview.ts";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";

export function SitesPage() {
  const auth = useAuth();
  const client = useClient(auth);
  const canisterId = pageCanisterId();
  const canister = canisterParam(window.location.search) ?? undefined;
  const { state, retry } = useOverview(client, auth.signedIn);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>(DEFAULT_SORT);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
      if (shortcutOf(e) !== "search") return;
      const input = searchRef.current;
      if (!input) return;
      e.preventDefault();
      input.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const visibleSites = useMemo(() => {
    if (state.status !== "ready") return [];
    return sortSites(filterSites(state.sites, query), sort);
  }, [state, query, sort]);

  const currentSort = SORTS.find((s) => s.id === sort) ?? SORTS[0];

  const statusText = useMemo(() => {
    if (!canisterId) return "";
    if (state.status === "loading" || state.status === "loading-overview") return "Loading.";
    if (state.status === "ready") {
      if (visibleSites.length === 0 && query.trim() !== "") return "No site matches your search.";
      return visibleSites.length === 1 ? "1 site." : `${visibleSites.length} sites.`;
    }
    return "";
  }, [canisterId, state.status, visibleSites.length, query]);

  const renderHeader = (owner: boolean, single: boolean) => (
    <div class="sites-head" data-sites-head>
      {!single && (
        <>
          <label class="sites-head__label" for="site-search">
            Search sites
          </label>
          <input
            ref={searchRef}
            type="search"
            id="site-search"
            class="input sites-head__search"
            data-site-search
            placeholder="Press / to search"
            value={query}
            onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          />
          <Menu
            items={SORTS.map((s) => ({ value: s.id, label: s.label, checked: s.id === sort }))}
            onPick={(v) => setSort(v as SortId)}
            triggerClass="button sites-head__sort"
            label="Sort sites"
          >
            <span>{currentSort.label}</span>
          </Menu>
        </>
      )}
      {owner ? (
        <a class="button button--primary" data-add-site href={addSiteLink(canister)}>
          Add site
        </a>
      ) : (
        <button type="button" class="button button--primary" onClick={() => void auth.signIn()}>
          Sign in
        </button>
      )}
    </div>
  );

  let body: ComponentChildren = null;
  if (!canisterId) {
    body = <Notice text={NO_CANISTER} action={{ label: "Read the docs", href: "/docs/index.html" }} />;
  } else if (state.status === "loading") {
    body = (
      <div class="dashboard__state" aria-busy="true">
        <p>Loading…</p>
      </div>
    );
  } else if (state.status === "loading-overview") {
    body = (
      <div class="sites" data-sites>
        {renderHeader(state.owner, state.ids.length === 1)}
        <SitesLoading ids={state.ids} />
      </div>
    );
  } else if (state.status === "ready") {
    const none = visibleSites.length === 0 && query.trim() !== "";
    body = (
      <div class="sites" data-sites>
        {renderHeader(state.owner, state.sites.length === 1)}
        <div class="site-grid" data-site-grid>
          {state.sites.length >= 2 && <AllSitesCard all={state.all} />}
          {visibleSites.map((s) => (
            <SiteCard key={s.site} site={s} canister={canister} />
          ))}
          {none && (
            <p class="site-grid__none" data-site-none>
              No site matches your search.
            </p>
          )}
        </div>
        {state.resources && <CanisterStatus resources={state.resources} />}
      </div>
    );
  } else if (state.status === "empty-owner" && client) {
    body = <CreateSite client={client} canister={canister} />;
  } else if (state.status === "empty-guest") {
    body = (
      <Notice
        text="No public sites yet. Sign in to see your sites."
        action={{ label: "Sign in", onClick: () => void auth.signIn() }}
      />
    );
  } else if (state.status === "not-owner") {
    body = (
      <div class="dashboard__state onboarding">
        <p>This Internet Identity is not an owner yet.</p>
        <p>
          Your principal: <code data-principal>{auth.principal}</code>
        </p>
        <p>An owner or a controller of the canister can add it with this command:</p>
        <pre class="snippet">
          <code data-command>{ownerCommand(canisterId, auth.principal)}</code>
        </pre>
        <button type="button" class="button" onClick={retry}>
          Check again
        </button>
      </div>
    );
  } else if (state.status === "error") {
    body = (
      <div class="dashboard__state dashboard__state--error" role="alert">
        <p>{state.error}</p>
        <button type="button" class="button" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <>
      <div class="dash-sky">
        <div class="dash-wrap">
          <AppHeader page="dashboard" auth={auth} />
          <p class="dash-message" id="message" role="status">
            {auth.error}
          </p>
          <div class="dash-say">
            <h1 class="say-h1" id="say">
              Dashboard
            </h1>
          </div>
        </div>
      </div>
      <main class="dash-wrap dash-main">
        <p id="report-status" class="visually-hidden" role="status">
          {statusText}
        </p>
        <div id="report">{body}</div>
      </main>
      <Footer />
    </>
  );
}
