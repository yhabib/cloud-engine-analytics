import type { ComponentChildren } from "preact";
import { prefetchSitePage } from "../lib/prefetch-site.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { SiteSwitcher, type SiteSwitcherHandle } from "../components/SiteSwitcher.tsx";
import { MemoryWarning } from "../components/MemoryWarning.tsx";
import { Notices } from "../components/Notices.tsx";
import { Footer } from "../components/Footer.tsx";
import { Notice } from "../components/Notice.tsx";
import { PaletteHost, usePalette } from "../components/PaletteHost.tsx";
import { signedInHint, useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import { docsUrl } from "../lib/docs-url.ts";
import { addSiteLink, canisterParam } from "../lib/links.ts";
import { readShape, writeShape } from "../lib/shape.ts";
import { settingsPath } from "../lib/shared.ts";
import { ownerCommand } from "../lib/onboarding.ts";
import { DEFAULT_SORT, filterSites, hourLabel, siteSummary, SORTS, type SortId, sortSites } from "../lib/overview.ts";
import { shortcutOf } from "../lib/shortcuts.ts";
import { CanisterStatus } from "./CanisterStatus.tsx";
import { CreateSite } from "./CreateSite.tsx";
import { SiteRow, SitesLoading } from "./SiteRow.tsx";
import { useOverview } from "./useOverview.ts";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";

// An owner with this many sites or fewer gets an "Add a site" row, so a short list does not leave the page empty.
const ADD_ROW_MAX = 3;

// A signed-in user who is not an owner sees only the sites that they may read. The note says so,
// and it does not say how many other sites there are.
function ViewerNote({ principal, canister }: { principal: string; canister?: string }) {
  const [copyLabel, setCopyLabel] = useState("Copy");
  return (
    <div class="sites-viewer" data-viewer-note>
      <p>
        <b>You are signed in as a viewer.</b> Owners see all sites.
      </p>
      <p class="sites-viewer__id">
        <span>Your principal:</span>
        <code data-principal>{principal}</code>
        <button
          class="button button--sm"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(principal);
              setCopyLabel("Copied");
            } catch {
              setCopyLabel("Retry");
            }
          }}
        >
          {copyLabel}
        </button>
        <a href={settingsPath(canister)}>See the add_owner command in Settings</a>
      </p>
    </div>
  );
}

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
  const palette = usePalette();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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

  const ready = state.status === "ready";
  // The count of rows is kept for the next load in this tab, so the list waits at its full height.
  const rows = state.status === "ready" ? state.sites.length : 0;
  useEffect(() => {
    if (rows > 0) writeShape(rows);
  }, [rows]);
  useEffect(() => {
    if (ready) prefetchSitePage();
  }, [ready]);

  const visibleSites = useMemo(() => {
    if (state.status !== "ready") return [];
    return sortSites(filterSites(state.sites, query), sort);
  }, [state, query, sort]);

  const summary = state.status === "ready" ? siteSummary(state.sites.length, state.all.visitors) : null;

  const statusText = useMemo(() => {
    if (!canisterId) return "";
    if (state.status === "loading" || state.status === "loading-overview") return "Loading.";
    if (state.status === "ready") {
      if (visibleSites.length === 0 && query.trim() !== "") return "No site matches your search.";
      return visibleSites.length === 1 ? "1 site." : `${visibleSites.length} sites.`;
    }
    return "";
  }, [canisterId, state.status, visibleSites.length, query]);

  // "wait": the owner is not known yet, and the button keeps its room.
  const renderTools = (owner: boolean | "wait") => (
    <>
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
      {owner === "wait" ? (
        <span class="button button--primary is-waiting" aria-hidden="true">
          Add site
        </span>
      ) : (
        owner && (
          <a class="button button--primary" data-add-site href={addSiteLink(canister)}>
            Add site
          </a>
        )
      )}
    </>
  );

  // The owner is known after the first answer. Until then a signed-in visitor counts as one.
  const [hint] = useState(signedInHint);
  const mayOwn = auth.ready ? auth.signedIn : hint;
  const list =
    !!canisterId && (state.status === "loading" || state.status === "loading-overview" || state.status === "ready");

  let body: ComponentChildren = null;
  if (!canisterId) {
    body = <Notice text={NO_CANISTER} action={{ label: "Read the docs", href: docsUrl() }} />;
  } else if (list) {
    const label = state.status === "ready" && hour !== null ? hourLabel(state.toHour, hour) : null;
    const searching = query.trim() !== "";
    body = (
      <div class="sites" data-sites>
        <div class="panel sites-panel">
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
              {visibleSites.length === 0 && searching && (
                <p class="s-none" data-site-none>
                  No site matches your search.
                </p>
              )}
              {state.owner && !searching && state.sites.length <= ADD_ROW_MAX && (
                <a class="s-add" data-add-row href={addSiteLink(canister)}>
                  <span aria-hidden="true">+</span> Add a site
                </a>
              )}
            </>
          ) : (
            <>
              <SitesLoading
                ids={state.status === "loading-overview" ? state.ids : null}
                count={Math.min(Math.max(Math.floor(Number(readShape(mayOwn))) || 1, 1), 100)}
                hosts={state.status === "loading-overview" ? state.owner : mayOwn}
              />
              {state.status === "loading-overview" && state.owner && state.ids.length <= ADD_ROW_MAX && (
                <span class="s-add is-waiting" aria-hidden="true">
                  + Add a site
                </span>
              )}
            </>
          )}
        </div>
        {/* Under the list, so that the list keeps its place when the note comes. */}
        {state.status === "ready" && !state.owner && auth.signedIn && auth.principal && (
          <ViewerNote principal={auth.principal} canister={canister} />
        )}
        {state.status === "ready" && state.resources && <CanisterStatus resources={state.resources} />}
        {state.status === "loading-overview" && state.owner && <CanisterStatus resources={null} />}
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
        <p class="state-lead">The sites did not load.</p>
        <p>{state.error}</p>
        <button type="button" class="button" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <>
      <div class="dash-wrap">
        <AppHeader
          page="dashboard"
          auth={auth}
          onJump={palette.show}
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
        <Notices>
          <MemoryWarning client={client} signedIn={auth.signedIn} />
          <p class="dash-message" id="message" role="status">
            {auth.error}
          </p>
        </Notices>
      </div>
      <main class="dash-wrap dash-main" id="content" tabIndex={-1}>
        <div class="sites-top" data-sites-head>
          <h1 class="sites-title">Sites</h1>
          {list && renderTools(state.status !== "loading" && state.owner ? true : mayOwn ? "wait" : false)}
        </div>
        {list && (
          <p class="sites-sum" data-sites-summary>
            {summary?.text}
            {summary?.change && (
              <span class="sites-delta" data-change={summary.direction}>
                {summary.word && <span aria-hidden="true">{summary.word === "Up" ? "▲ " : "▼ "}</span>}
                <span class="visually-hidden">{summary.word} </span>
                {summary.change}
                <span class="visually-hidden"> on the 24 hours before</span>
              </span>
            )}
          </p>
        )}
        <p id="report-status" class="visually-hidden" role="status">
          {statusText}
        </p>
        <div id="report">{body}</div>
      </main>
      {/* The length of the list is not known yet, so the footer has no place yet. */}
      <Footer client={client} waiting={!!canisterId && state.status === "loading"} />
      <PaletteHost
        open={palette.open}
        onClose={palette.hide}
        page="sites"
        canister={canister}
        auth={auth}
        client={client}
        overview={state}
      />
    </>
  );
}
