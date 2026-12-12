import type { RefObject } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { addSiteLink } from "../lib/links.ts";
import { type FullClient, formatNumber, sitePath } from "../lib/shared.ts";
import { type OverviewState, useOverview } from "../sites/useOverview.ts";
import { placeMenu } from "./Menu.tsx";

// The popover of the site switcher; loaded on the first open.
export function SiteSwitcherMenu(props: {
  id: string;
  client: FullClient | null;
  signedIn: boolean;
  site: string | null;
  canister?: string;
  overview?: OverviewState;
  onPick?: (site: string) => void;
  // Each new request opens the menu, under the anchor when there is one.
  request: { n: number; anchor: HTMLElement | null };
  onOpen: (open: boolean) => void;
  trigger: RefObject<HTMLElement | null>;
}) {
  const { id, client, signedIn, site, canister, overview, onPick, request, onOpen, trigger } = props;
  const shell = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const onResize = useCallback(() => {
    const at = anchor.current?.isConnected ? anchor.current : trigger.current;
    if (at && shell.current) placeMenu(at, shell.current);
  }, [trigger]);
  const onMounted = useCallback((el: HTMLInputElement | null) => {
    input.current = el;
    if (el && shell.current?.matches(":popover-open")) el.focus();
  }, []);

  useEffect(() => {
    anchor.current = request.anchor;
    const el = shell.current;
    if (el && !el.matches(":popover-open")) el.showPopover();
  }, [request]);

  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    const onBefore = (e: Event) => {
      if ((e as ToggleEvent).newState !== "open") return;
      el.style.visibility = "hidden";
      el.style.left = "0px";
      el.style.top = "0px";
    };
    const onToggle = (e: Event) => {
      const next = (e as ToggleEvent).newState === "open";
      setOpen(next);
      onOpen(next);
      if (!next) return;
      onResize();
      el.style.visibility = "";
      input.current?.focus();
    };
    el.addEventListener("beforetoggle", onBefore);
    el.addEventListener("toggle", onToggle);
    return () => {
      el.removeEventListener("beforetoggle", onBefore);
      el.removeEventListener("toggle", onToggle);
    };
  }, [onOpen, onResize]);

  const [query, setQuery] = useState("");
  const own = useOverview(overview ? null : client, signedIn);
  const state = overview ?? own.state;
  const retry = own.retry;

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    onResize();
  }, [state.status, query, onResize]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all: { site: string; host?: string; visitors: number | null }[] =
      state.status === "ready"
        ? state.sites.map((s) => ({ site: s.site, host: state.hosts[s.site], visitors: s.visitors }))
        : state.status === "loading-overview"
          ? state.ids.map((id) => ({ site: id, visitors: null }))
          : [];
    return all.filter((s) => !q || s.site.toLowerCase().includes(q) || s.host?.toLowerCase().includes(q));
  }, [state, query]);

  const go = (e: MouseEvent, to: string) => {
    if (!onPick || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    shell.current?.hidePopover();
    onPick(to);
  };

  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    const close = () => {
      if (el.matches(":popover-open")) el.hidePopover();
      trigger.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const all = [...el.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      const at = all.indexOf(document.activeElement as HTMLElement);
      let next: number | null = null;
      if (e.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % all.length;
      else if (e.key === "ArrowUp") next = at < 0 ? all.length - 1 : (at - 1 + all.length) % all.length;
      else if (e.key === "Home" && at >= 0) next = 0;
      else if (e.key === "End" && at >= 0) next = all.length - 1;
      else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Tab") close();
      if (next === null || all.length === 0) return;
      e.preventDefault();
      all[next]?.focus();
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [shell, trigger]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, onResize]);

  const owner = "owner" in state && state.owner;

  return (
    // biome-ignore lint/a11y/useSemanticElements: a popover menu has no native element
    <div id={id} ref={shell} class="pick-menu pick-menu--wide" role="menu" aria-label="Sites" popover="auto">
      <label class="pick-search">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" stroke-linecap="round" />
        </svg>
        <input
          ref={onMounted}
          type="text"
          placeholder="Search sites"
          aria-label="Search sites"
          autocomplete="off"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.currentTarget.closest("[role=menu]")?.querySelector<HTMLElement>("a.pick-item")?.click();
          }}
        />
      </label>
      <div class="pick-list">
        {state.status === "error" ? (
          <p class="pick-empty" role="alert">
            {state.error}{" "}
            {!overview && (
              <button type="button" class="pick-retry" onClick={retry}>
                Retry
              </button>
            )}
          </p>
        ) : (
          <>
            <div class="pick-cap">
              <span>Site</span>
              <span>Visitors today</span>
            </div>
            {rows.map((s) => (
              <a
                key={s.site}
                role="menuitem"
                class="pick-item"
                tabIndex={-1}
                aria-current={s.site === site ? "true" : undefined}
                href={sitePath(s.site, { canister })}
                onClick={(e) => go(e, s.site)}
              >
                <i class="dash-mono" aria-hidden="true">
                  {s.site.charAt(0).toUpperCase()}
                </i>
                <span class="pick-label">
                  {s.site}
                  {s.host && <small>{s.host}</small>}
                </span>
                <span class="pick-note">{s.visitors === null ? "…" : formatNumber(s.visitors)}</span>
              </a>
            ))}
            {rows.length === 0 && state.status !== "loading" && query.trim() !== "" && (
              <p class="pick-empty">No site matches “{query}”.</p>
            )}
            {state.status === "loading" && (
              <p class="pick-empty" aria-busy="true">
                …
              </p>
            )}
          </>
        )}
      </div>
      <div class="pick-foot">
        <a role="menuitem" tabIndex={-1} href={sitePath(null, { canister })}>
          All sites
        </a>
        {owner && (
          <a role="menuitem" tabIndex={-1} href={addSiteLink(canister)}>
            Add site
          </a>
        )}
      </div>
    </div>
  );
}
