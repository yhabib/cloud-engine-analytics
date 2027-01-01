import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { docsUrl } from "../lib/docs-url.ts";
import { canisterParam } from "../lib/links.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import { readHint, signedInHint, writeHint } from "../lib/hints.ts";
import { ownerCheck } from "../lib/owner-check.ts";
import { settingsPath, sitePath } from "../lib/shared.ts";
import { hideUntilPlaced, placeMenu } from "./Menu.tsx";
import { ThemeToggle, useTheme } from "./ThemeToggle.tsx";
import type { AuthState } from "./useAuth.ts";

const isApple = () => /Mac|iPhone|iPad|iPod/.test(globalThis.navigator?.platform ?? "");

const shorten = (p: string) => (p.length > 9 ? `${p.slice(0, 5)}…${p.slice(-3)}` : p);

const icon = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": 2,
  "stroke-linecap": "round" as const,
  focusable: "false",
};

// The popover menu of the bar: the account when signed in, else only the nav links (under 900 px).
function BarMenu(props: {
  trigger: (id: string) => ComponentChildren;
  children: ComponentChildren;
  menuClass?: string;
  label: string;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = menu.current;
    if (!el) return;
    const items = () =>
      [...el.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')].filter((i) => i.offsetParent !== null);
    const onToggle = (e: Event) => {
      if ((e as ToggleEvent).newState !== "open") return;
      const trigger = el.parentElement?.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(id)}"]`);
      if (trigger) placeMenu(trigger, el);
      el.style.visibility = "";
      items()[0]?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      let next: number | null = null;
      if (e.key === "ArrowDown") next = (at + 1) % all.length;
      else if (e.key === "ArrowUp") next = (at - 1 + all.length) % all.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = all.length - 1;
      if (next === null || all.length === 0) return;
      e.preventDefault();
      all[next]?.focus();
    };
    el.addEventListener("beforetoggle", hideUntilPlaced);
    el.addEventListener("toggle", onToggle);
    el.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("beforetoggle", hideUntilPlaced);
      el.removeEventListener("toggle", onToggle);
      el.removeEventListener("keydown", onKey);
    };
  }, [id]);

  return (
    <>
      {props.trigger(id)}
      {/* biome-ignore lint/a11y/useSemanticElements: a popover menu has no native element */}
      <div
        id={id}
        ref={menu}
        class={`pick-menu dash-account-menu ${props.menuClass ?? ""}`}
        role="menu"
        aria-label={props.label}
        popover="auto"
      >
        {props.children}
      </div>
    </>
  );
}

export function AppHeader(props: {
  page: "dashboard" | "settings";
  auth: AuthState;
  switcher?: ComponentChildren;
  onJump?: () => void;
  // Undefined: the page does not know yet if the signed-in identity is an owner.
  owner?: boolean;
}) {
  const { page, auth, switcher, onJump, owner } = props;
  const canister = canisterParam(globalThis.location?.search ?? "") ?? undefined;
  const home = sitePath(null, { canister });
  const docs = docsUrl();
  const current = (name: string) => (page === name ? "page" : undefined);
  const signedIn = auth.ready && auth.signedIn && auth.principal;
  // Until the auth is ready, the account slot has the shape of the last visit.
  const [hint] = useState(signedInHint);
  const theme = useTheme();
  // Settings is for owners. For a signed-out visitor and for a viewer it has nothing but a text.
  const [hinted] = useState(() => readHint("viewer"));
  const viewer =
    auth.ready && !auth.signedIn ? false : owner === undefined ? hinted : !owner && ownerCheck.hasOwner !== false;
  useEffect(() => writeHint("viewer", viewer), [viewer]);
  const item = (menu: boolean) => (menu ? { role: "menuitem" as const, tabIndex: -1 } : {});
  const links = (menu: boolean) => (
    <>
      <a href={home} aria-current={current("dashboard")} {...item(menu)}>
        Sites
      </a>
      {!viewer && (signedIn || (!auth.ready && hint)) && (
        <a href={settingsPath(canister)} aria-current={current("settings")} {...item(menu)}>
          Settings
        </a>
      )}
      <a href={docs} {...outsideLinkAttrs(docs)} {...item(menu)}>
        Docs
      </a>
    </>
  );

  return (
    <header class={`dash-top ${signedIn || (!auth.ready && hint) ? "" : "dash-top--out"}`}>
      <a class="skip-link" href="#content">
        Skip to content
      </a>
      <div class="dash-lead">
        <a class="dash-brand" href={home} aria-label="Analytics">
          <img src="/icon.svg" width="28" height="28" alt="" />
          <span class="dash-brand-word">Analytics</span>
        </a>
        {switcher && (
          <>
            <span class="dash-slash" aria-hidden="true">
              /
            </span>
            {switcher}
          </>
        )}
      </div>
      <nav class="dash-nav" aria-label="Main">
        {links(false)}
      </nav>
      <span class="dash-spacer" />
      {onJump && (
        <button type="button" class="dash-jump" aria-label="Jump to" onClick={onJump}>
          <svg {...icon} aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <span>Jump to…</span>
          <kbd>{isApple() ? "⌘K" : "Ctrl K"}</kbd>
        </button>
      )}
      <ThemeToggle state={theme} />
      {signedIn ? (
        <BarMenu
          label="Account"
          trigger={(id) => (
            <button
              type="button"
              class="dash-who"
              popovertarget={id}
              aria-haspopup="menu"
              aria-label={`Account: ${auth.principal}. Sign out is in this menu.`}
            >
              <i aria-hidden="true" />
              <span>{shorten(auth.principal ?? "")}</span>
            </button>
          )}
        >
          <div class="dash-account-id">{auth.principal}</div>
          <div class="dash-account-links">{links(true)}</div>
          <button
            type="button"
            role="menuitem"
            class="pick-item"
            tabIndex={-1}
            disabled={auth.busy}
            onClick={() => void auth.signOut()}
          >
            Sign out
          </button>
        </BarMenu>
      ) : !auth.ready && hint ? (
        <span class="dash-who dash-who--wait" aria-hidden="true">
          <i />
          <span>{"\u00a0".repeat(9)}</span>
        </span>
      ) : (
        <>
          <BarMenu
            menuClass="dash-nav-menu"
            label="Menu"
            trigger={(id) => (
              <button type="button" class="dash-menu-btn" popovertarget={id} aria-haspopup="menu" aria-label="Menu">
                <svg {...icon} aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
            )}
          >
            <div class="dash-account-links">{links(true)}</div>
            {/* Under 480 px the theme button of the bar moves here, so the site name has room. */}
            <button
              type="button"
              role="menuitem"
              class="pick-item dash-menu-theme"
              tabIndex={-1}
              onClick={theme.toggle}
            >
              {theme.label}
            </button>
          </BarMenu>
          <button
            type="button"
            class="dash-pill"
            disabled={!auth.ready || auth.busy}
            onClick={() => void auth.signIn()}
          >
            Sign in
          </button>
        </>
      )}
    </header>
  );
}
