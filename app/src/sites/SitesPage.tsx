import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { SiteSwitcher, type SiteSwitcherHandle } from "../components/SiteSwitcher.tsx";
import { MemoryWarning } from "../components/MemoryWarning.tsx";
import { lazy } from "../components/lazy.tsx";
import { Footer } from "../components/Footer.tsx";
import { Notice } from "../components/Notice.tsx";
import { useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import type { PaletteAct, PaletteContext } from "../lib/palette.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import { docsUrl } from "../lib/docs-url.ts";
import { addSiteLink, canisterParam } from "../lib/links.ts";
import { ownerCommand } from "../lib/onboarding.ts";
import { DEFAULT_SORT, filterSites, hourLabel, siteSentence, SORTS, type SortId, sortSites } from "../lib/overview.ts";
import { shortcutOf } from "../lib/shortcuts.ts";
import { sitePath } from "../lib/shared.ts";
import { CanisterStatus } from "./CanisterStatus.tsx";
import { CreateSite } from "./CreateSite.tsx";
import { SiteRow, SitesLoading } from "./SiteRow.tsx";
import { useOverview } from "./useOverview.ts";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";

const LazyPalette = lazy(() => import("../components/Palette.tsx").then((m) => m.Palette));

export function SitesPage() {
  const auth = useAuth();
  const client = useClient(auth);
  const canisterId = pageCanisterId();
  const canister = canisterParam(window.location.search) ?? undefined;
  const { state, retry } = useOverview(client, auth.signedIn);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>(DEFAULT_SORT);
  const [hour, setHour] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const switcher = useRef<SiteSwitcherHandle>(null);
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]:not(.pal)")) setPalette((open) => !open);
        return;
      }
      if (document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
      const action = shortcutOf(e);
      if (action === "site" && switcher.current) {
        e.preventDefault();
        switcher.current.open();
        return;
      }
      if (action !== "search") return;
      const input = searchRef.current;
      if (!input) return;
      e.preventDefault();
      input.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const paletteContext = useMemo<PaletteContext>(
    () => ({
      sites: state.status === "ready" ? state.sites.map(({ site, host }) => ({ site, host })) : [],
    }),
    [state],
  );
  const runPalette = (act: PaletteAct) => {
    if (act.kind === "site") location.assign(sitePath(act.site, { canister }));
    else if (act.kind === "theme") document.querySelector<HTMLButtonElement>("[data-theme-toggle]")?.click();
  };

  const visibleSites = useMemo(() => {
    if (state.status !== "ready") return [];
    return sortSites(filterSites(state.sites, query), sort);
  }, [state, query, sort]);

  const sentence =
    state.status === "ready"
      ? siteSentence(
          state.sites.map((site) => site.site),
          state.all.visitors,
        )
      : null;

  const statusText = useMemo(() => {
    if (!canisterId) return "";
    if (state.status === "loading" || state.status === "loading-overview") return "Loading.";
    if (state.status === "ready") {
      if (visibleSites.length === 0 && query.trim() !== "") return "No site matches your search.";
      return visibleSites.length === 1 ? "1 site." : `${visibleSites.length} sites.`;
    }
    return "";
  }, [canisterId, state.status, visibleSites.length, query]);

  const renderTools = (owner: boolean) => (
    <div class="sites-tools" data-sites-head>
      <div class="sites-search">
        <label class="visually-hidden" for="site-search">
          Search sites
        </label>
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" stroke-linecap="round" />
        </svg>
        <input
          ref={searchRef}
          type="search"
          id="site-search"
          class="input"
          data-site-search
          placeholder="Search sites"
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setHour(null);
          }}
        />
        <kbd>/</kbd>
      </div>
      <fieldset class="sites-sort" aria-label="Sort sites">
        {SORTS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)}>
            {label}
          </button>
        ))}
      </fieldset>
      <span class="sites-spacer" />
      {owner && (
        <a class="button button--primary" data-add-site href={addSiteLink(canister)}>
          Add site
        </a>
      )}
    </div>
  );

  let body: ComponentChildren = null;
  if (!canisterId) {
    body = <Notice text={NO_CANISTER} action={{ label: "Read the docs", href: docsUrl() }} />;
  } else if (state.status === "loading" || state.status === "loading-overview" || state.status === "ready") {
    const label = state.status === "ready" && hour !== null ? hourLabel(state.toHour, hour) : null;
    body = (
      <div class="sites" data-sites>
        {renderTools(state.status !== "loading" && state.owner)}
        <div class="s-head">
          <span>Site</span>
          <span class={label ? "hour" : undefined}>{label ?? "Visitors per hour, last 24 hours"}</span>
          <span>Visitors</span>
          <span>Change</span>
          <span>Page views</span>
        </div>
        {state.status === "ready" ? (
          <>
            <ul class="s-list">
              {visibleSites.map((site) => (
                <SiteRow
                  key={site.site}
                  site={site}
                  canister={canister}
                  canisterId={canisterId}
                  hour={hour}
                  onHour={setHour}
                />
              ))}
            </ul>
            {visibleSites.length === 0 && query.trim() !== "" && <p data-site-none>No site matches your search.</p>}
            {state.resources && <CanisterStatus resources={state.resources} geoVersion={state.geoVersion} />}
          </>
        ) : (
          <SitesLoading ids={state.status === "loading-overview" ? state.ids : []} />
        )}
      </div>
    );
  } else if (state.status === "empty-owner" && client) {
    body = <CreateSite client={client} canister={canister} />;
  } else if (state.status === "empty-guest") {
    body = <Notice text="Sign in to see your sites." />;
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
          <AppHeader
            page="dashboard"
            auth={auth}
            onJump={() => setPalette(true)}
            switcher={
              <SiteSwitcher
                client={client}
                signedIn={auth.signedIn}
                site={null}
                canister={canister}
                overview={state}
                handle={switcher}
              />
            }
          />
          <MemoryWarning client={client} signedIn={auth.signedIn} />
          <p class="dash-message" id="message" role="status">
            {auth.error}
          </p>
          <div class="dash-say sites-say">
            <h1 class="say-h1" id="say">
              {sentence ? (
                <>
                  {sentence.subject} had <b>{sentence.count}</b> in the last 24 hours.
                </>
              ) : (
                "Site visitors in the last day."
              )}
            </h1>
            <p class="say-sub">
              {sentence?.change && (
                <>
                  <span data-change={sentence.direction}>{sentence.change}</span> on the 24 hours before.
                </>
              )}
            </p>
          </div>
        </div>
      </div>
      <main class="dash-wrap dash-main">
        <p id="report-status" class="visually-hidden" role="status">
          {statusText}
        </p>
        <div id="report">{body}</div>
      </main>
      <Footer client={client} />
      {palette && <LazyPalette open onClose={() => setPalette(false)} context={paletteContext} onRun={runPalette} />}
    </>
  );
}
