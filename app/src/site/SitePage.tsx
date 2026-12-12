import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "../components/AppHeader.tsx";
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
import { siteToday } from "../lib/site-zone.ts";
import { reportStatus } from "../lib/status.ts";
import { type Bucket, type Filter, parseParams, parseRoute, RANGES, sitePath } from "../lib/shared.ts";
import { readSingleKeys, shortcutOf, writeSingleKeys } from "../lib/shortcuts.ts";
import { ActiveFilters } from "./BarList.tsx";
import { ChartPanel } from "./ChartPanel.tsx";
import { Devices } from "./Devices.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { Header } from "./Header.tsx";
import { Live } from "./Live.tsx";
import { Pages } from "./Pages.tsx";
import { ChartContext, type ChartLink } from "./scrub.ts";
import { Sources } from "./Sources.tsx";
import type { SiteActions, SiteState } from "./types.ts";
import { useSite } from "./useSite.ts";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";
const NO_PAGE = "This page does not exist.";

// The route decides; the hooks of a site live in SiteView.
export function SitePage() {
  const route = parseRoute(window.location.pathname, window.location.search);
  if (route.name !== "site") {
    const canister = canisterParam(window.location.search) ?? undefined;
    return (
      <Frame>
        <Notice
          text={NO_PAGE}
          action={{
            label: "Show all sites",
            href: sitePath(null, { canister }),
          }}
        />
      </Frame>
    );
  }
  return <SiteView site={route.site} />;
}

// The page without a site: the header, a message and the footer.
function Frame({ children }: { children: ComponentChildren }) {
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
      <main class="dash-wrap dash-main">{children}</main>
      <Footer client={client} />
    </>
  );
}

function SiteView({ site }: { site: string }) {
  const auth = useAuth();
  const client = useClient(auth);
  const credit = <LazyAttribution client={client} />;
  const canisterId = pageCanisterId();
  const canister = canisterParam(window.location.search);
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

  const [help, setHelp] = useState(false);
  const [custom, setCustom] = useState(false);
  const [singleKeys, setSingleKeys] = useState(() => readSingleKeys(safeStorage()));
  const switcher = useRef<SiteSwitcherHandle>(null);
  const metricMenu = useRef<MenuHandle>(null);

  const now = useRef({ view, actions, stale, singleKeys });
  now.current = { view, actions, stale, singleKeys };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".pick-menu:popover-open, dialog[open]")) return;
      const { view: v, actions: a, stale: frozen, singleKeys: single } = now.current;
      const action = shortcutOf(e, { singleKeys: single });
      if (!action) return;
      if (action === "site" || action === "metric") {
        const menu = action === "site" ? switcher.current : metricMenu.current;
        if (menu) {
          e.preventDefault();
          menu.open();
        }
      } else if (action === "custom") {
        if (!frozen && v.stats && v.from !== null && v.to !== null) {
          e.preventDefault();
          setCustom(true);
        }
      } else if (RANGES.some((r) => r.id === action)) {
        a.selectRange(action);
      } else if (action === "prev" || action === "next") {
        if (!frozen && v.stats) controls.current?.step(action === "prev" ? -1 : 1);
      } else if (action === "escape") {
        controls.current?.reset();
      } else if (action === "help") {
        setHelp((open) => !open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const { stats } = view;
  const status = state.status;
  const text = stats
    ? stale
      ? reportStatus({ kind: "loading" })
      : reportStatus({ kind: "report", site, rangeId: view.range })
    : status === "loading"
      ? reportStatus({ kind: "loading" })
      : "";

  let body: ComponentChildren = null;
  if (!canisterId) {
    body = <Notice text={NO_CANISTER} action={{ label: "Read the docs", href: docsUrl() }} />;
  } else if (stats) {
    body = <Report state={view} actions={actions} credit={credit} />;
  } else if (status === "not-found") {
    const href = sitePath(null, {
      canister: canisterParam(window.location.search) ?? undefined,
    });
    body = <Notice text={NO_SITE} action={{ label: "Show all sites", href }} />;
  } else if (status === "waiting") {
    body = <LazyWaiting site={site} canisterId={canisterId} />;
  } else if (status === "error") {
    if (state.error === FILTER_RANGE_TOO_LARGE) {
      body = <Notice text={FILTER_RANGE_TOO_LARGE} />;
    } else if (state.error === NOT_PUBLIC && !auth.signedIn) {
      body = <Notice text={NOT_PUBLIC} />;
    } else if (state.error === NOT_PUBLIC && !state.owner) {
      body = <LazyNotOwner canisterId={canisterId} principal={auth.principal} onRetry={actions.retry} />;
    } else {
      body = (
        <div class="dashboard__state dashboard__state--error" role="alert">
          <p>{state.error}</p>
          <button type="button" class="button" onClick={actions.retry}>
            Retry
          </button>
        </div>
      );
    }
  } else {
    body = (
      <div class="dashboard__state" aria-busy="true">
        <p>Loading…</p>
      </div>
    );
  }

  return (
    <ChartContext.Provider value={link}>
      <div class="dash-sky">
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
      {help && (
        <LazyHelp
          open={help}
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
          open={custom}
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

function lazy<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  return function Lazy(props: P) {
    const [Comp, setComp] = useState<ComponentType<P> | null>(() => loaded);
    useEffect(() => {
      if (loaded) return;
      let cancelled = false;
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
          if (!cancelled) setComp(() => c);
        },
        () => {},
      );
      return () => {
        cancelled = true;
      };
    }, []);
    return Comp ? <Comp {...props} /> : null;
  };
}

const LazyAttribution = lazy(() => import("../components/Attribution.tsx").then((m) => m.Attribution));
const LazyPlaces = lazy(() => import("./Places.tsx").then((m) => m.Places));
const LazyEvents = lazy(() => import("./Events.tsx").then((m) => m.Events));
const LazyGoals = lazy(() => import("./Goals.tsx").then((m) => m.Goals));
const LazyFunnels = lazy(() => import("./Funnels.tsx").then((m) => m.Funnels));
const LazyWaiting = lazy(() => import("./Waiting.tsx").then((m) => m.Waiting));
const LazyNotOwner = lazy(() => import("./Waiting.tsx").then((m) => m.NotOwner));
const LazyMemoryWarning = lazy(() => import("../components/MemoryWarning.tsx").then((m) => m.MemoryWarning));
const LazyHelp = lazy(() => import("./Help.tsx").then((m) => m.Help));
const LazyRangeDialog = lazy(() => import("./RangeDialog.tsx").then((m) => m.RangeDialog));

function Report({ state, actions, credit }: { state: SiteState; actions: SiteActions; credit: ComponentChildren }) {
  const { stats } = state;
  if (!stats) return null;
  const onFilter = state.range === "realtime" ? undefined : actions.setFilter;
  return (
    <div class="ledger-parts">
      <ActiveFilters.Provider value={{ filters: state.filters, onRemove: actions.removeFilter }}>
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
          <div class="ledger-strip">
            <LazyPlaces stats={stats} note={credit} onFilter={onFilter} />
            <Devices stats={stats} onFilter={onFilter} />
          </div>
          <LazyEvents state={state} onSelect={actions.selectEvent} onFilter={onFilter} />
          {state.range !== "realtime" && <LazyGoals state={state} onFilter={onFilter} />}
          {state.range !== "realtime" && <LazyFunnels state={state} actions={actions} />}
        </div>
      </ActiveFilters.Provider>
    </div>
  );
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
