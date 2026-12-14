import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { Attribution } from "../components/Attribution.tsx";
import { Footer } from "../components/Footer.tsx";
import type { MenuHandle } from "../components/Menu.tsx";
import { SiteSwitcher, type SiteSwitcherHandle } from "../components/SiteSwitcher.tsx";
import { Notice } from "../components/Notice.tsx";
import { useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import { docsUrl } from "../lib/docs-url.ts";
import { NO_SITE, NOT_PUBLIC } from "../lib/errors.ts";
import { FILTER_RANGE_TOO_LARGE } from "../lib/filters.ts";
import { canisterParam } from "../lib/links.ts";
import { kindOf } from "../lib/series.ts";
import { siteToday } from "../lib/site-zone.ts";
import { reportStatus } from "../lib/status.ts";
import { type Bucket, type FilterDimension, METRICS, parseRoute, RANGES, sitePath } from "../lib/shared.ts";
import { readSingleKeys, shortcutOf, writeSingleKeys } from "../lib/shortcuts.ts";
import { ActiveFilters, RuledRows } from "./BarList.tsx";
import { ChartPanel } from "./ChartPanel.tsx";
import { CompareMenu } from "./CompareMenu.tsx";
import { ControlBar } from "./ControlBar.tsx";
import { Devices } from "./Devices.tsx";
import { Header } from "./Header.tsx";
import { Help } from "./Help.tsx";
import { Live } from "./Live.tsx";
import type { NoteRequest } from "./Notes.tsx";
import { Pages } from "./Pages.tsx";
import { ChartContext, type ChartLink } from "./scrub.ts";
import { Sources } from "./Sources.tsx";
import type { SiteActions, SiteState } from "./types.ts";
import { useSite } from "./useSite.ts";
import { NotOwner, Waiting } from "./Waiting.tsx";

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
  const credit = <Attribution client={client} />;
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
  const link = useMemo<ChartLink>(() => ({ bucket, setBucket, lower, controls }), [bucket, lower]);

  // The sky is painted behind the page, down to the bottom of the chart, so that the control bar can stay sticky.
  const page = useRef<HTMLDivElement>(null);
  const horizon = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The marker after the chart is a block in the wrapper, which is its offset parent.
    const ro = new ResizeObserver(() => page.current?.style.setProperty("--sky-h", `${horizon.current?.offsetTop}px`));
    ro.observe(page.current as Element);
    return () => ro.disconnect();
  }, []);

  const [help, setHelp] = useState(false);
  const [picker, setPicker] = useState<"range" | "compare" | null>(null);
  const [noteRequest, setNoteRequest] = useState<NoteRequest | null>(null);
  const [singleKeys, setSingleKeys] = useState(() => readSingleKeys(safeStorage()));
  const [filterMenu, setFilterMenu] = useState<{
    anchor: HTMLElement;
    dimension: FilterDimension | null;
    seq: number;
  } | null>(null);
  const openFilter = (anchor: HTMLElement, dimension: FilterDimension | null) =>
    setFilterMenu((prev) => ({ anchor, dimension, seq: (prev?.seq ?? 0) + 1 }));
  const switcher = useRef<SiteSwitcherHandle>(null);
  const metricMenu = useRef<MenuHandle>(null);

  useEffect(() => {
    setNoteRequest(null);
  }, [site]);

  const now = useRef({ view, actions, stale, singleKeys, compare: state.compare });
  now.current = { view, actions, stale, singleKeys, compare: state.compare };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".pick-menu:popover-open, .filter-menu:popover-open, dialog[open]")) return;
      const { view: v, actions: a, stale: frozen, singleKeys: single, compare } = now.current;
      const action = shortcutOf(e, { singleKeys: single });
      if (!action) return;
      const menu = action === "site" ? switcher.current : action === "metric" ? metricMenu.current : null;
      if (menu) {
        e.preventDefault();
        menu.open();
      } else if (action === "custom") {
        if (!frozen && v.stats && v.from !== null && v.to !== null) {
          e.preventDefault();
          setPicker("range");
        }
      } else if (action.startsWith("metric:")) {
        const id = action.slice(7);
        // Visit duration is only for days and months, as in the menu of the sentence.
        const kind = kindOf(v, siteToday(v.siteZone));
        if (id !== "visit-duration" || kind === "day" || kind === "month") a.selectMetric(id);
      } else if (RANGES.some((r) => r.id === action)) a.selectRange(action);
      else if (action === "filter") {
        const button = document.querySelector<HTMLButtonElement>(".bar .tool-btn");
        if (button && !button.disabled) {
          e.preventDefault();
          openFilter(button, null);
        }
      } else if (action === "compare") a.selectCompare({ mode: compare.mode === "off" ? "previous" : "off" });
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

  const { stats } = view;
  const compared = picker === "compare" ? view.compared : null;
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
    body = <Waiting site={site} canisterId={canisterId} />;
  } else if (status === "error") {
    const err = state.error;
    const notPublic = err === NOT_PUBLIC;
    body =
      err === FILTER_RANGE_TOO_LARGE || (notPublic && !auth.signedIn) ? (
        <Notice text={err} />
      ) : notPublic && !state.owner ? (
        <NotOwner canisterId={canisterId} principal={auth.principal} onRetry={actions.retry} />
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
      <div class="dash-page" ref={page}>
        <div class="dash-wrap">
          <AppHeader
            page="dashboard"
            auth={auth}
            onJump={() => setHelp(true)}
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
              onSite={(el) => switcher.current?.open(el)}
              metricMenu={metricMenu}
              stale={stale}
            />
          </div>
        </div>
        <ControlBar
          state={view}
          actions={actions}
          onCustom={() => setPicker("range")}
          onFilter={openFilter}
          compare={<CompareMenu state={view} actions={actions} onCustom={() => setPicker("compare")} />}
          live={
            <Live count={view.range === "realtime" ? null : view.live} onOpen={() => actions.selectRange("realtime")} />
          }
        />
        <div class="dash-wrap">
          <ChartPanel state={view} actions={actions} />
          {firstLoad && <SkyFrame />}
        </div>
        <div ref={horizon} />
        <div style="display: contents" ref={setLower} />
        <main class="dash-wrap dash-main">
          <p id="report-status" class="visually-hidden" role="status">
            {text}
          </p>
          <div id="report" class={stale ? "is-stale" : undefined} aria-busy={stale ? "true" : undefined}>
            {body}
          </div>
        </main>
      </div>
      <Footer client={client} credit={credit} />
      {help && (
        <Help
          open
          onClose={() => setHelp(false)}
          singleKeys={singleKeys}
          onSingleKeys={(on) => {
            setSingleKeys(on);
            writeSingleKeys(safeStorage(), on);
          }}
        />
      )}
      {filterMenu && (
        <LazyFilterMenu
          key={filterMenu.seq}
          anchor={filterMenu.anchor}
          dimension={filterMenu.dimension}
          state={view}
          actions={actions}
          onClose={() => setFilterMenu(null)}
        />
      )}
      {picker && (
        <LazyRangeDialog
          open
          title={picker === "compare" ? "Compare with" : undefined}
          onClose={() => setPicker(null)}
          from={compared?.kind === "hours" ? compared.prevDay : (compared?.from ?? view.from)}
          to={compared?.kind === "hours" ? compared.prevDay : (compared?.to ?? view.to)}
          today={siteToday(state.siteZone)}
          zoneName={state.siteZone.zone}
          onApply={
            picker === "compare"
              ? (from, to) => actions.selectCompare({ mode: "custom", from, to })
              : actions.selectCustomRange
          }
        />
      )}
    </ChartContext.Provider>
  );
}

function lazy<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  return function Lazy(props: P) {
    const [Comp, setComp] = useState<ComponentType<P> | null>(() => loaded);
    useEffect(() => {
      if (loaded) return;
      let live = true;
      pending ??= load().then(
        (c) => {
          loaded = c;
          return c;
        },
        (err) => {
          pending = null;
          throw err;
        },
      );
      pending.then(
        (c) => {
          if (live) setComp(() => c);
        },
        () => {},
      );
      return () => {
        live = false;
      };
    }, []);
    return Comp ? <Comp {...props} /> : null;
  };
}

const LazyPlaces = lazy(() => import("./Places.tsx").then((m) => m.Places));
const LazyEvents = lazy(() => import("./ledger.ts").then((m) => m.Events));
const LazyNotes = lazy(() => import("./ledger.ts").then((m) => m.Notes));
const LazyRangeDialog = lazy(() => import("./RangeDialog.tsx").then((m) => m.RangeDialog));
const LazyFilterMenu = lazy(() => import("./FilterMenu.tsx").then((m) => m.FilterMenu));
const LazyGoals = lazy(() => import("./ledger.ts").then((m) => m.Goals));
const LazyFunnels = lazy(() => import("./ledger.ts").then((m) => m.Funnels));
const LazyMemoryWarning = lazy(() => import("../components/MemoryWarning.tsx").then((m) => m.MemoryWarning));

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
