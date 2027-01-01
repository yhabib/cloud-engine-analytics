import type { Ref } from "preact";
import { useCallback, useId, useImperativeHandle, useRef, useState } from "preact/hooks";
import type { FullClient } from "../lib/shared.ts";
import type { OverviewState } from "../sites/useOverview.ts";
import type { SiteSwitcherMenu } from "./SiteSwitcherMenu.tsx";

type Body = typeof SiteSwitcherMenu;
let loaded: Body | null = null;
// The popover comes with the first open, so the bar costs only the button.
const load = () => import("./SiteSwitcherMenu.tsx").then((m) => (loaded = m.SiteSwitcherMenu));

export type SiteSwitcherHandle = { open(anchor?: HTMLElement): void };

export function SiteSwitcher(props: {
  client: FullClient | null;
  signedIn: boolean;
  site: string | null;
  canister?: string;
  overview?: OverviewState;
  onPick?: (site: string) => void;
  handle?: Ref<SiteSwitcherHandle>;
}) {
  const { site, handle, overview, ...rest } = props;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [Menu, setMenu] = useState<Body | null>(() => loaded);
  const [request, setRequest] = useState({ n: 0, anchor: null as HTMLElement | null });
  const [open, setOpen] = useState(false);
  // A press on the button closes an open menu (light dismiss) before the click comes.
  const wasOpen = useRef(false);

  const ask = useCallback((anchor: HTMLElement | null) => {
    if (!loaded)
      load().then(
        (c) => setMenu(() => c),
        () => {},
      );
    setRequest((r) => ({ n: r.n + 1, anchor }));
  }, []);
  useImperativeHandle(handle, () => ({ open: (el) => ask(el ?? null) }), [ask]);

  return (
    <>
      <button
        type="button"
        ref={trigger}
        class="dash-switch"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Site: ${site ?? "all sites"}. Change the site.`}
        title="Change the site (S)"
        onPointerDown={() => {
          wasOpen.current = open;
        }}
        onClick={() => {
          if (!wasOpen.current) ask(null);
          wasOpen.current = false;
        }}
      >
        {/* The count keeps its room while the list loads, so the row does not move when it comes. */}
        <i class={!site && overview?.status === "loading" ? "dash-mono is-waiting" : "dash-mono"} aria-hidden="true">
          {site
            ? site.charAt(0).toUpperCase()
            : overview?.status === "ready"
              ? overview.sites.length
              : overview?.status === "loading-overview"
                ? overview.ids.length
                : ""}
        </i>
        <span>{site ?? "All sites"}</span>
        <svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true" focusable="false">
          <path
            d="M3 4.5 6 2l3 2.5M3 7.5 6 10l3-2.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      {Menu && (
        <Menu id={id} site={site} overview={overview} {...rest} request={request} onOpen={setOpen} trigger={trigger} />
      )}
    </>
  );
}
