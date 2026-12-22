import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
import { Footer } from "../components/Footer.tsx";
import { SiteSwitcher, type SiteSwitcherHandle } from "../components/SiteSwitcher.tsx";
import { Notice } from "../components/Notice.tsx";
import { Notices } from "../components/Notices.tsx";
import { PaletteHost, usePalette } from "../components/PaletteHost.tsx";
import { signedInHint, useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";
import { ownerCheck, setNoAccessHint } from "../lib/owner-check.ts";
import { pageCanisterId } from "../lib/canister-id.ts";
import { docsUrl } from "../lib/docs-url.ts";
import { NO_SITE, NOT_PUBLIC } from "../lib/errors.ts";
import { FILTER_RANGE_TOO_LARGE } from "../lib/filters.ts";
import { canisterParam } from "../lib/links.ts";
import { kindOf } from "../lib/series.ts";
import { readShape, shapeState } from "../lib/shape.ts";
import { siteToday } from "../lib/site-zone.ts";
import { reportStatus } from "../lib/status.ts";
import {
  type Bucket,
  DEFAULT_RANGE,
  type FilterDimension,
  NOTE_RANGE,
  parseRoute,
  RANGES,
  sitePath,
} from "../lib/shared.ts";
import { readSingleKeys, shortcutOf, writeSingleKeys } from "../lib/shortcuts.ts";
import { ActiveFilters, type FrameTab, PanelFrame, panelShape } from "./BarList.tsx";
import { ChartPanel, OverviewFrame } from "./ChartPanel.tsx";
import { CompareMenu } from "./CompareMenu.tsx";
import { ControlBar } from "./ControlBar.tsx";
import { Devices } from "./Devices.tsx";
import { Header } from "./Header.tsx";
import { Help } from "./Help.tsx";
import { Live } from "./Live.tsx";
import type { NoteRequest } from "./Notes.tsx";
import { Pages } from "./Pages.tsx";
import { frameSlot, noDataBefore, room } from "./room.ts";
import { ChartContext, type ChartLink } from "./scrub.ts";
import { Share } from "./Share.tsx";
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
      <div class="dash-wrap">
        <AppHeader page="dashboard" auth={auth} />
        <Notices>
          <LazyMemoryWarning client={client} signedIn={auth.signedIn} />
        </Notices>
        <h1 class="visually-hidden">Dashboard</h1>
      </div>
      <main class="dash-wrap dash-main" id="content" tabIndex={-1}>
        {allSites(NO_PAGE, canisterParam(location.search) ?? undefined)}
      </main>
      <Footer client={client} />
    </>
  );
}

function SiteView({ site }: { site: string }) {
  const auth = useAuth();
  const client = useClient(auth);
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
  // The controls show the new range and comparison at once. A new filter waits for its data, so that the page
  // moves one time only. The overview knows that its data is old, and dims.
  // After a failed load they mark the range of the data that is on screen.
  const bar: SiteState =
    stale && !state.failed
      ? { ...view, range: state.range, compare: state.compare, from: state.from, to: state.to }
      : view;
  const overview: SiteState = stale ? { ...view, loading: true } : view;

  const [bucket, setBucket] = useState<Bucket | null>(null);
  const controls = useRef<ChartLink["controls"]["current"]>(null);
  const link = useMemo<ChartLink>(() => ({ bucket, setBucket, controls }), [bucket]);

  const [help, setHelp] = useState(false);
  const palette = usePalette();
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
      if (action === "site") {
        e.preventDefault();
        switcher.current?.open();
      } else if (action === "custom") {
        if (!frozen && v.stats && v.from !== null && v.to !== null) {
          e.preventDefault();
          setPicker("range");
        }
      } else if (action.startsWith("metric:")) {
        const id = action.slice(7);
        // Visit duration is only for days and months.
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

  // A command of the palette that this page runs, with the guards of the single keys.
  const runCommand = (id: string) => {
    if (id.startsWith("range:")) actions.selectRange(id.slice(6));
    else if (id.startsWith("metric:")) {
      const metric = id.slice(7);
      const kind = kindOf(view, siteToday(view.siteZone));
      if (metric !== "visit-duration" || kind === "day" || kind === "month") actions.selectMetric(metric);
    } else if (id === "custom") {
      if (!stale && view.stats && view.from !== null && view.to !== null) setPicker("range");
    } else if (id === "compare") actions.selectCompare({ mode: state.compare.mode === "off" ? "previous" : "off" });
    else if (id === "help") setHelp(true);
    else if (id === "filter") {
      const button = document.querySelector<HTMLButtonElement>(".bar .tool-btn");
      if (button && !button.disabled) openFilter(button, null);
    }
  };

  // The report waits for the code of its lazy panels, so it comes in one step.
  const [panels, setPanels] = useState(false);
  useEffect(() => {
    Promise.allSettled([LazyPlaces.load(), LazyConversions.load(), LazyMovers.load()]).then(() => setPanels(true));
  }, []);

  const { stats } = view;
  // A change of the comparison gives or takes the room of the change line at the click, not when the answer arrives.
  if (state.range !== "realtime" && state.compare.mode !== view.compare.mode) room.line = state.compare.mode !== "off";
  const compared = picker === "compare" ? view.compared : null;
  const status = state.status;
  // A load that ends in another answer than "not an owner" ends the owner check.
  if (status !== "loading" && !(status === "error" && state.error === NOT_PUBLIC)) ownerCheck.asked = false;
  // The identity is an owner: the sites page must not show the owner block of an older load.
  if (state.owner) setNoAccessHint(null);
  // "Check again" is at work: the owner block stays in its place, and its button says so.
  const checking = ownerCheck.asked && !stats && status === "loading" && auth.signedIn;
  const firstLoad = Boolean(canisterId) && !stats && status === "loading" && !checking;
  const text = state.failed
    ? ""
    : stale || (!stats && status === "loading")
      ? reportStatus({ kind: "loading" })
      : stats
        ? reportStatus({ kind: "report", site, rangeId: view.range })
        : "";

  // A site that the visitor cannot see, or that does not exist, has no report: the page has no controls for one.
  const closed = !stats && (status === "not-found" || checking || (status === "error" && state.error === NOT_PUBLIC));

  // A message takes the place of the report. It is a new block that fades in, not the old block in a new place.
  const shape = stats || firstLoad ? "report" : checking ? "error" : status;

  let body: ComponentChildren = null;
  if (!canisterId) {
    body = <Notice text={NO_CANISTER} action={{ label: "Read the docs", href: docsUrl() }} />;
  } else if (checking) {
    body = (
      <LazyOwnerSetup
        client={client}
        canisterId={canisterId}
        principal={auth.principal}
        onRetry={actions.retry}
        checking
      />
    );
  } else if (stats && panels) {
    body = (
      <Report
        state={view}
        stats={stats}
        actions={actions}
        noteRequest={noteRequest}
        movers={moversDue(state, view)}
        complete={!state.loading && !state.failed}
      />
    );
  } else if (stats) {
    body = <ReportFrame state={state} movers={moversDue(state, view) !== "off"} />;
  } else if (status === "not-found") {
    body = allSites(NO_SITE, canister ?? undefined);
  } else if (status === "waiting") {
    body = <LazyWaiting site={site} canisterId={canisterId} client={client} />;
  } else if (status === "error") {
    const err = state.error;
    const notPublic = err === NOT_PUBLIC;
    body =
      err === FILTER_RANGE_TOO_LARGE || (notPublic && !auth.signedIn) ? (
        <Notice text={err} />
      ) : notPublic && !state.owner ? (
        <LazyOwnerSetup client={client} canisterId={canisterId} principal={auth.principal} onRetry={actions.retry} />
      ) : (
        <div class="dashboard__state dashboard__state--error" role="alert">
          <p class="state-lead">The data did not load.</p>
          <button type="button" class="button" onClick={actions.retry}>
            Retry
          </button>
          <details class="state-details">
            <summary>Details</summary>
            <p>{err}</p>
          </details>
        </div>
      );
  } else {
    body = <ReportFrame state={state} movers={moversDue(state, view) !== "off"} />;
  }

  return (
    <ChartContext.Provider value={link}>
      <div class="dash-page">
        <div class="dash-wrap">
          <AppHeader
            page="dashboard"
            auth={auth}
            onJump={palette.show}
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
          <Notices>
            <LazyMemoryWarning client={client} signedIn={auth.signedIn} />
            <p class="dash-message" id="message" role="status">
              {auth.error}
            </p>
            {state.failed && (
              <div class="dash-failed" role="alert">
                <span>The new data did not load.</span>
                <button type="button" class="button button--sm" onClick={actions.retry}>
                  Retry
                </button>
                <details class="state-details">
                  <summary>Details</summary>
                  <p>{state.failed}</p>
                </details>
              </div>
            )}
          </Notices>
          <Header state={view} />
        </div>
        {/* A site with no data: the controls keep their room and show when the first visit comes. */}
        {!closed && (
          <div class={status === "waiting" ? "bar-slot is-waiting" : "bar-slot"}>
            <ControlBar
              state={bar}
              actions={actions}
              onCustom={() => setPicker("range")}
              onFilter={openFilter}
              compare={<CompareMenu state={bar} actions={actions} onCustom={() => setPicker("compare")} />}
              live={
                <Live
                  count={view.range === "realtime" ? (view.realtime?.live ?? view.live) : view.live}
                  pressed={bar.range === "realtime"}
                  onToggle={() => actions.selectRange(bar.range === "realtime" ? DEFAULT_RANGE : "realtime")}
                />
              }
              share={<Share state={view} />}
            />
          </div>
        )}
        {/* The skip link of the header leads here: the tiles are the first content. */}
        <div class="dash-wrap" id="content" tabIndex={-1}>
          <ChartPanel state={overview} actions={actions} />
          {firstLoad && <OverviewFrame state={state} />}
        </div>
        <main class="dash-wrap dash-main" key={shape}>
          <p id="report-status" class="visually-hidden" role="status">
            {text}
          </p>
          <div
            id="report"
            class={stale ? "is-stale" : undefined}
            aria-busy={stale && !state.failed ? "true" : undefined}
          >
            {body}
          </div>
        </main>
      </div>
      <Footer client={client} key={shape} />
      <PaletteHost
        open={palette.open}
        onClose={palette.hide}
        page="site"
        site={site}
        canister={canister ?? undefined}
        range={view.range}
        comparing={state.compare.mode !== "off"}
        auth={auth}
        client={client}
        onSite={actions.selectSite}
        onRun={runCommand}
      />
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

const LAZY_RETRY_MS = 3000;

function lazy<P extends object>(fetch: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const load = () =>
    (pending ??= fetch().then(
      (c) => {
        loaded = c;
        return c;
      },
      (err) => {
        pending = null;
        throw err;
      },
    ));
  function Lazy(props: P) {
    const [Comp, setComp] = useState<ComponentType<P> | null>(() => loaded);
    useEffect(() => {
      if (loaded) return;
      let live = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      // A failed request for the code must not leave the place empty: the block asks again.
      const ask = () =>
        load().then(
          (c) => {
            if (live) setComp(() => c);
          },
          () => {
            if (live) timer = setTimeout(ask, LAZY_RETRY_MS);
          },
        );
      ask();
      return () => {
        live = false;
        clearTimeout(timer);
      };
    }, []);
    return Comp ? <Comp {...props} /> : null;
  }
  Lazy.load = load;
  return Lazy;
}

const LazyPlaces = lazy(() => import("./Places.tsx").then((m) => m.Places));
const LazyMovers = lazy(() => import("./Movers.tsx").then((m) => m.Movers));
const LazyConversions = lazy(() => import("./ledger.ts").then((m) => m.Conversions));
// The panels of the first view: their code loads with the page, while the data is on its way.
for (const panel of [LazyPlaces, LazyMovers, LazyConversions]) panel.load().catch(() => {});
// A rare screen on this page: its code is not in the start chunk.
const LazyOwnerSetup = lazy(() => import("../components/OwnerSetup.tsx").then((m) => m.OwnerSetup));
const LazyWaiting = lazy(() => import("./Waiting.tsx").then((m) => m.Waiting));
const LazyRangeDialog = lazy(() => import("./RangeDialog.tsx").then((m) => m.RangeDialog));
const LazyFilterMenu = lazy(() => import("./FilterMenu.tsx").then((m) => m.FilterMenu));
const LazyMemoryWarning = lazy(() => import("../components/MemoryWarning.tsx").then((m) => m.MemoryWarning));

// The "What changed" strip needs day rows of the period before. "today" compares hours, and the days around a note
// have no period before.
const moversAsked = (state: SiteState) =>
  state.range !== "realtime" && state.range !== "today" && state.range !== NOTE_RANGE && state.compare.mode !== "off";
const hasMovers = (state: SiteState) =>
  state.previousRows?.kind === "days" && Number(state.previous?.total?.visitors) > 0;
// "off": no strip. "frame": the room of the strip, while its data loads. "on": the strip.
// The newest choice of the visitor decides, so the strip comes and goes at the click, not when the answer arrives.
function moversDue(state: SiteState, view: SiteState): "off" | "frame" | "on" {
  // After a failed load the report on screen stays, and its strip with it.
  if (!moversAsked(state.failed ? view : state)) return "off";
  if (!view.stats) return "frame";
  if (moversAsked(view) && hasMovers(view)) return "on";
  // The period before has no visitors: the strip says so, and keeps its room.
  return state.loading && !moversAsked(view) ? "frame" : "on";
}

// A panel with data has the height of the list that it shows. After that the panel only grows: a shorter list from a
// new range or filter, or a shorter tab, keeps the room. So the page moves only when a longer list or the map opens.
function useKeptRoom() {
  const grid = useRef<HTMLDivElement>(null);
  const watch = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    let width = innerWidth;
    const observer = new ResizeObserver((entries) => {
      // Another window width gives each panel another natural height: start again.
      const reset = innerWidth !== width;
      width = innerWidth;
      for (const { target, contentRect } of entries) {
        const body = target as HTMLElement;
        if (reset) body.style.minHeight = "";
        else if (contentRect.height > (Number.parseFloat(body.style.minHeight) || 0))
          body.style.minHeight = `${contentRect.height}px`;
      }
    });
    watch.current = observer;
    return () => observer.disconnect();
  }, []);
  // A lazy panel arrives later: each render looks for new bodies.
  useEffect(() => {
    for (const body of grid.current?.querySelectorAll(".panel-body") ?? []) watch.current?.observe(body);
  });
  return grid;
}

// Reads the shape of each panel from the page, a moment after the report is complete, and keeps it for the next load.
function useShapeRecord(root: { current: HTMLDivElement | null }, complete: boolean) {
  useEffect(() => {
    if (!complete) return;
    // A sign-out while the timer waits: the report of the old state must not be kept under the new one.
    const state = shapeState();
    const timer = setTimeout(() => {
      // The chunk of the Conversions panel: it is on the page by now.
      void import("./ledger.ts").then((m) => m.recordShape(root.current?.parentElement, state));
    }, 300);
    return () => clearTimeout(timer);
  });
}

function Report({
  state,
  stats,
  actions,
  noteRequest,
  movers,
  complete,
}: {
  state: SiteState;
  stats: NonNullable<SiteState["stats"]>;
  actions: SiteActions;
  noteRequest: NoteRequest | null;
  movers: "off" | "frame" | "on";
  complete: boolean;
}) {
  const onFilter = state.range === "realtime" ? undefined : actions.setFilter;
  const grid = useKeptRoom();
  useShapeRecord(grid, complete);
  // No data in the period before: the report has no strip, and the chart foot says it. The lists move up one time,
  // in one step with the answer. The frame of the next load has no slot (shape-record.ts).
  const none = movers === "on" && noDataBefore(state);
  return (
    <div class="ledger-parts">
      <ActiveFilters.Provider
        value={{ filters: state.filters, onRemove: actions.removeFilter, onClear: actions.clearFilters }}
      >
        <div class="ledger" data-movers={none ? "none" : undefined}>
          {movers !== "off" && !none && (
            <div class="movers-slot" style={stripRoom()}>
              {movers === "frame" ? <MoversFrame /> : <LazyMovers state={state} stats={stats} onFilter={onFilter} />}
            </div>
          )}
          <div class="ledger-grid ledger-grid--fit" ref={grid}>
            <Sources stats={stats} onFilter={onFilter} />
            <Pages stats={stats} filtered={state.filters.length > 0 || state.recut} onFilter={onFilter} />
            {/* The slot keeps the place of the panel while its code loads. */}
            <div class="ledger-slot">
              <LazyPlaces stats={stats} onFilter={onFilter} />
            </div>
            <Devices stats={stats} onFilter={onFilter} />
          </div>
          {/* The slot keeps the room of the panel while its code loads. */}
          <div class="ledger-slot ledger-slot--conversions">
            <LazyConversions state={state} actions={actions} onFilter={onFilter} noteRequest={noteRequest} />
          </div>
        </div>
      </ActiveFilters.Provider>
    </div>
  );
}

// The height of the strip in the last report of this address. The style uses it on a narrow screen only, where the
// strip has rows: a wide screen has one height.
const stripRoom = () => (room.strip ? { "--strip-room": `${room.strip}px` } : undefined);

function MoversFrame() {
  return (
    <section class="panel movers movers--frame" aria-hidden="true">
      <h2 class="movers-title">What changed</h2>
      <ul class="movers-list movers-list--frame">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <span class="mover">
              <span class="wait-block" />
            </span>
          </li>
        ))}
      </ul>
      {/* The room of the "All" link. */}
      <span class="ledger-more is-waiting">
        All <span>→</span>
      </span>
    </section>
  );
}

const tabs = (list: string): FrameTab[] =>
  list.split(",").map((text, i) => {
    const [title, short] = text.split("|");
    return { id: title, title, short, name: i === 0 ? title.replace(/s$/, "").replace(/ie$/, "y") : undefined };
  });
// The tabs of each panel, as the panel shows them. The first one gives the name column.
const SOURCES = tabs("Channels,Referrers,Source,Medium,Campaign,Ref");
const PAGES = tabs("Top pages|Top,Entry pages|Entry,Exit pages|Exit,Bounce rate|Bounce").map((t, i) =>
  i ? t : { ...t, name: "Page" },
);
const PLACES = tabs("Countries,Map,Languages");
const DEVICES = tabs("Browsers,Systems,Screens");

// The report before the first answer: each panel with its real head, and rows that wait.
function ReportFrame({ state, movers }: { state: SiteState; movers: boolean }) {
  const realtime = state.range === "realtime";
  // With no shape, a guess: a signed-in visitor is most often an owner, who has each tab. A guest has Events.
  const conversions: FrameTab[] = (realtime || !signedInHint() ? ["Events"] : ["Goals", "Events", "Funnels"]).map(
    (title) => ({
      id: title,
      title,
    }),
  );
  // The shape of the last view of this address, if the browser has it.
  const shape = readShape(signedInHint()) as Record<string, unknown> | null;
  return (
    <div class="ledger-parts" aria-busy="true">
      <div class="ledger" aria-hidden="true">
        {frameSlot(movers) && (
          <div class="movers-slot" style={stripRoom()}>
            <MoversFrame />
          </div>
        )}
        <div class="ledger-grid ledger-grid--fit">
          <PanelFrame title="Sources" name="sources" shape={panelShape(shape?.sources)} tabs={SOURCES} />
          <PanelFrame title="Pages" name="pages" shape={panelShape(shape?.pages)} tabs={PAGES} />
          <div class="ledger-slot">
            <PanelFrame title="Locations" name="locations" shape={panelShape(shape?.locations)} tabs={PLACES} />
          </div>
          <PanelFrame title="Devices" name="devices" shape={panelShape(shape?.devices)} tabs={DEVICES} />
        </div>
        <div class="ledger-slot ledger-slot--conversions">
          <PanelFrame
            title="Conversions"
            name="conversions"
            shape={panelShape(shape?.conversions)}
            tabs={conversions}
            wide
          />
        </div>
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
