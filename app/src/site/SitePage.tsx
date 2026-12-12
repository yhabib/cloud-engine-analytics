import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { lazy } from "../components/lazy.tsx";
import { Footer } from "../components/Footer.tsx";
import type { MenuHandle } from "../components/Menu.tsx";
import { SiteSwitcher, type SiteSwitcherHandle } from "../components/SiteSwitcher.tsx";
import { Notice } from "../components/Notice.tsx";
import { useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import type { PaletteAct, PaletteContext } from "../lib/palette.ts";
import { docsUrl } from "../lib/docs-url.ts";
import { NO_SITE, NOT_PUBLIC } from "../lib/errors.ts";
import { FILTER_RANGE_TOO_LARGE } from "../lib/filters.ts";
import { canisterParam } from "../lib/links.ts";
import { siteToday } from "../lib/site-zone.ts";
import { reportStatus } from "../lib/status.ts";
import { type Bucket, METRICS, parseRoute, RANGES, sitePath } from "../lib/shared.ts";
import { readSingleKeys, shortcutOf, writeSingleKeys } from "../lib/shortcuts.ts";
import { ActiveFilters, RuledRows } from "./BarList.tsx";
import { ChartPanel } from "./ChartPanel.tsx";
import { Devices } from "./Devices.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { Header } from "./Header.tsx";
import { Live } from "./Live.tsx";
import type { NoteRequest } from "./Notes.tsx";
import { Pages } from "./Pages.tsx";
import { ChartContext, type ChartLink } from "./scrub.ts";
import { Sources } from "./Sources.tsx";
import type { SiteActions, SiteState } from "./types.ts";
import { useSite } from "./useSite.ts";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";
const NO_PAGE = "This page does not exist.";

const allSites = (text: string, canister?: string) => (
  <Notice text={text} action={{ label: "Show all sites", href: sitePath(null, { canister }) }} />
);

// The route decides; the hooks of a site live in SiteView.
export function SitePage() {
  const route = parseRoute(location.pathname, location.search);
  return route.name === "site" ? <SiteView site={route.site} /> : <NotFound />;
}

// The page without a site: the header, a message and the footer.
function NotFound() {
  const auth = useAuth();
  const client = useClient(auth);
  return (
    <>
      <div class="dash-sky">
        <div class="dash-wrap">
          <AppHeader page="dashboard" auth={auth} />
          <LazyMemoryWarning client={client} signedIn={auth.signedIn} />
          <div class="dash-say">
            <h1 class="say-h1">Dashboard</h1>
          </div>
        </div>
      </div>
      <main class="dash-wrap dash-main">{allSites(NO_PAGE, canisterParam(location.search) ?? undefined)}</main>
      <Footer client={client} />
    </>
  );
}

function SiteView({ site }: { site: string }) {
  const auth = useAuth();
  const client = useClient(auth);
  const credit = <LazyAttribution client={client} />;
  const canisterId = pageCanisterId();
  const canister = canisterParam(location.search);
  const { state, actions } = useSite({
    client,
    site,
    canister,
    signedIn: auth.signedIn,
  });

  // While a new range loads, the report on screen stays as it was, dimmed.
  const stale = state.loading && state.stats !== null;
  const shown = useRef(state);
  if (!stale) shown.current = state;
  const view: SiteState = stale ? { ...shown.current, live: state.live } : state;

  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [lower, setLower] = useState<HTMLElement | null>(null);
  const controls = useRef<ChartLink["controls"]["current"]>(null);
  const [compared, setCompared] = useState(false);
  const link = useMemo<ChartLink>(
    () => ({ bucket, setBucket, lower, controls, compared, setCompared }),
    [bucket, lower, compared],
  );

  const [help, setHelp] = useState(false);
  const [palette, setPalette] = useState(false);
  const [custom, setCustom] = useState(false);
  const [noteRequest, setNoteRequest] = useState<NoteRequest | null>(null);
  const [singleKeys, setSingleKeys] = useState(() => readSingleKeys(safeStorage()));
  const switcher = useRef<SiteSwitcherHandle>(null);
  const metricMenu = useRef<MenuHandle>(null);

  useEffect(() => {
    setNoteRequest(null);
  }, [site]);

  const now = useRef({ view, actions, stale, singleKeys });
  now.current = { view, actions, stale, singleKeys };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const other = document.querySelector("dialog[open]:not(.pal)");
        if (!other) setPalette((open) => !open);
        return;
      }
      if (document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
      const { view: v, actions: a, stale: frozen, singleKeys: single } = now.current;
      const action = shortcutOf(e, { singleKeys: single });
      if (!action) return;
      const menu = action === "site" ? switcher.current : action === "metric" ? metricMenu.current : null;
      if (menu) {
        e.preventDefault();
        menu.open();
      } else if (action === "custom") {
        if (!frozen && v.stats && v.from !== null && v.to !== null) {
          e.preventDefault();
          setCustom(true);
        }
      } else if (RANGES.some((r) => r.id === action)) a.selectRange(action);
      else if (action === "prev" || action === "next") {
        if (!frozen && v.stats) controls.current?.step(action === "prev" ? -1 : 1);
      } else if (action === "escape") controls.current?.reset();
      else if (action === "note") {
        if (v.owner && v.site) {
          e.preventDefault();
          const day = controls.current?.day() ?? siteToday(v.siteZone);
          setNoteRequest((prev) => ({ day, seq: (prev?.seq ?? 0) + 1 }));
        }
      } else if (action === "help") setHelp((open) => !open);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const paletteContext = useMemo<PaletteContext>(
    () => ({
      sites: state.sites.map((id) => ({ site: id })),
      view: { range: view.range, metric: view.metric, compared, filters: view.filters, stats: view.stats },
    }),
    [state.sites, view.range, view.metric, compared, view.filters, view.stats],
  );
  const runPalette = (act: PaletteAct) => {
    if (act.kind === "site") actions.selectSite(act.site);
    else if (act.kind === "sites") location.assign(sitePath(null, { canister: canister ?? undefined }));
    else if (act.kind === "range") actions.selectRange(act.id);
    else if (act.kind === "metric") actions.selectMetric(act.id);
    else if (act.kind === "filter") actions.setFilter(act.filter);
    else if (act.kind === "clear") actions.clearFilters();
    else if (act.kind === "compare") setCompared(act.on);
    else document.querySelector<HTMLButtonElement>("[data-theme-toggle]")?.click();
  };

  const { stats } = view;
  const status = state.status;
  const firstLoad = Boolean(canisterId) && !stats && status === "loading";
  const text =
    stale || (!stats && status === "loading")
      ? reportStatus({ kind: "loading" })
      : stats
        ? reportStatus({ kind: "report", site, rangeId: view.range })
        : "";

  let body: ComponentChildren = null;
  if (!canisterId) {
    body = <Notice text={NO_CANISTER} action={{ label: "Read the docs", href: docsUrl() }} />;
  } else if (stats) {
    body = <Report state={view} stats={stats} actions={actions} credit={credit} noteRequest={noteRequest} />;
  } else if (status === "not-found") {
    body = allSites(NO_SITE, canister ?? undefined);
  } else if (status === "waiting") {
    body = <LazyWaiting site={site} canisterId={canisterId} />;
  } else if (status === "error") {
    const err = state.error;
    const notPublic = err === NOT_PUBLIC;
    body =
      err === FILTER_RANGE_TOO_LARGE || (notPublic && !auth.signedIn) ? (
        <Notice text={err} />
      ) : notPublic && !state.owner ? (
        <LazyNotOwner canisterId={canisterId} principal={auth.principal} onRetry={actions.retry} />
      ) : (
        <div class="dashboard__state dashboard__state--error" role="alert">
          <p>{err}</p>
          <button type="button" class="button" onClick={actions.retry}>
            Retry
          </button>
        </div>
      );
  } else {
    body = <ReportFrame />;
  }

  return (
    <ChartContext.Provider value={link}>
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
                site={site}
                canister={canister ?? undefined}
                onPick={actions.selectSite}
                handle={switcher}
              />
            }
          />
          <LazyMemoryWarning client={client} signedIn={auth.signedIn} />
          <p class="dash-message" id="message" role="status">
            {auth.error}
          </p>
          <div class="dash-say">
            <Header
              state={view}
              actions={actions}
              onCustom={() => setCustom(true)}
              onSite={(el) => switcher.current?.open(el)}
              metricMenu={metricMenu}
              stale={stale}
            >
              <Live count={view.site ? view.live : null} onOpen={() => actions.selectRange("realtime")} />
            </Header>
          </div>
          <FilterBar state={view} actions={actions} />
          <ChartPanel state={view} actions={actions} />
          {firstLoad && <SkyFrame />}
        </div>
      </div>
      <div style="display: contents" ref={setLower} />
      <main class="dash-wrap dash-main">
        <p id="report-status" class="visually-hidden" role="status">
          {text}
        </p>
        <div id="report" class={stale ? "is-stale" : undefined} aria-busy={stale ? "true" : undefined}>
          {body}
        </div>
      </main>
      <Footer client={client} credit={credit} />
      {palette && <LazyPalette open onClose={() => setPalette(false)} context={paletteContext} onRun={runPalette} />}
      {help && (
        <LazyHelp
          open
          onClose={() => setHelp(false)}
          singleKeys={singleKeys}
          onSingleKeys={(on) => {
            setSingleKeys(on);
            writeSingleKeys(safeStorage(), on);
          }}
        />
      )}
      {custom && (
        <LazyRangeDialog
          open
          onClose={() => setCustom(false)}
          from={view.from}
          to={view.to}
          today={siteToday(state.siteZone)}
          zoneName={state.siteZone.zone}
          onApply={actions.selectCustomRange}
        />
      )}
    </ChartContext.Provider>
  );
}

const LazyAttribution = lazy(() => import("../components/Attribution.tsx").then((m) => m.Attribution));
const LazyPlaces = lazy(() => import("./Places.tsx").then((m) => m.Places));
const LazyEvents = lazy(() => import("./ledger.ts").then((m) => m.Events));
const LazyNotes = lazy(() => import("./ledger.ts").then((m) => m.Notes));
const LazyGoals = lazy(() => import("./ledger.ts").then((m) => m.Goals));
const LazyFunnels = lazy(() => import("./ledger.ts").then((m) => m.Funnels));
const LazyWaiting = lazy(() => import("./Waiting.tsx").then((m) => m.Waiting));
const LazyNotOwner = lazy(() => import("./Waiting.tsx").then((m) => m.NotOwner));
const LazyMemoryWarning = lazy(() => import("../components/MemoryWarning.tsx").then((m) => m.MemoryWarning));
const LazyHelp = lazy(() => import("./Help.tsx").then((m) => m.Help));
const LazyPalette = lazy(() => import("../components/Palette.tsx").then((m) => m.Palette));
const LazyRangeDialog = lazy(() => import("./RangeDialog.tsx").then((m) => m.RangeDialog));

function Report({
  state,
  stats,
  actions,
  credit,
  noteRequest,
}: {
  state: SiteState;
  stats: NonNullable<SiteState["stats"]>;
  actions: SiteActions;
  credit: ComponentChildren;
  noteRequest: NoteRequest | null;
}) {
  const onFilter = state.range === "realtime" ? undefined : actions.setFilter;
  const showNotes = Boolean(state.owner && state.site);
  return (
    <div class="ledger-parts">
      <ActiveFilters.Provider
        value={{ filters: state.filters, onRemove: actions.removeFilter, onClear: actions.clearFilters }}
      >
        <div class="ledger">
          {state.range === "realtime" && <p class="ledger-window">Today ({state.siteZone.zone})</p>}
          <div class="ledger-cols">
            <Pages
              stats={stats}
              owner={state.owner}
              filtered={state.filters.length > 0 || state.recut}
              onFilter={onFilter}
            />
            <Sources stats={stats} onFilter={onFilter} />
          </div>
          <LazyPlaces stats={stats} note={credit} onFilter={onFilter} />
          <Devices stats={stats} onFilter={onFilter} />
          <div class={showNotes ? "ledger-pair" : "ledger-pair ledger-pair--single"}>
            <div class="ledger-pair__col">
              <LazyEvents state={state} onSelect={actions.selectEvent} onFilter={onFilter} />
            </div>
            {showNotes && <LazyNotes key={state.site} state={state} actions={actions} request={noteRequest} />}
          </div>
          {state.range !== "realtime" && (
            <>
              <LazyGoals state={state} onFilter={onFilter} />
              <LazyFunnels state={state} actions={actions} />
            </>
          )}
        </div>
      </ActiveFilters.Provider>
    </div>
  );
}

function SkyFrame() {
  return (
    <div class="dash-frame" aria-hidden="true">
      <div class="metric-row">
        {METRICS.map(({ id, unit }) => (
          <div key={id} class="metric-tile">
            <span class="metric-label">{unit}</span>
            <b class="metric-num">–</b>
          </div>
        ))}
      </div>
      <div class="dash-plot plot-chart">
        <div class="plot-grid" />
        <div class="plot-grid" />
      </div>
    </div>
  );
}

function ReportFrame() {
  return (
    <div class="ledger-parts" aria-busy="true">
      <div class="ledger">
        {(
          [
            ["ledger-cols", ["Pages", "Sources"], 5],
            ["ledger-strip", ["Countries", "Devices"], 4],
          ] as const
        ).map(([cls, titles, count]) => (
          <div class={cls} key={cls}>
            {titles.map((title) => (
              <section class="ledger-section" key={title}>
                <div class="ledger-head">
                  <h2 class="ledger-title">{title}</h2>
                </div>
                <RuledRows count={count} />
              </section>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function safeStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
