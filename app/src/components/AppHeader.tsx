import { useEffect, useRef, useState } from "preact/hooks";
import { docsUrl } from "../lib/docs-url.ts";
import { canisterParam } from "../lib/links.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import { settingsPath, sitePath } from "../lib/shared.ts";
import { ThemeToggle } from "./ThemeToggle.tsx";
import type { AuthState } from "./useAuth.ts";

export function AppHeader(props: { page: "dashboard" | "settings"; auth: AuthState; onHelp?: () => void }) {
  const { page, auth, onHelp } = props;
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const canister = canisterParam(globalThis.location?.search ?? "") ?? undefined;
  const home = sitePath(null, { canister });
  const docs = docsUrl();
  const current = (name: string) => (page === name ? "page" : undefined);

  // The compact menu closes on Escape and on a click outside of it.
  useEffect(() => {
    if (!open) return;
    nav.current?.querySelector("a")?.focus();
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!toggle.current?.contains(t) && !nav.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header class="dash-top">
      <a class="dash-brand" href={home}>
        <img src="/icon.svg" width="28" height="28" alt="" />
        Analytics
      </a>
      <button
        type="button"
        ref={toggle}
        class="dash-nav-toggle"
        aria-controls="dash-nav"
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => setOpen(!open)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <nav class="dash-nav" id="dash-nav" aria-label="Main" ref={nav}>
        <a href={home} aria-current={current("dashboard")}>
          Dashboard
        </a>
        <a href={settingsPath(canister)} aria-current={current("settings")}>
          Settings
        </a>
        <a href={docs} {...outsideLinkAttrs(docs)}>
          Docs
        </a>
      </nav>
      <span class="dash-spacer" />
      <ThemeToggle />
      {onHelp && (
        <button type="button" id="help-button" aria-label="Keyboard shortcuts" onClick={onHelp}>
          ?
        </button>
      )}
      <button
        type="button"
        class="dash-pill"
        disabled={!auth.ready || auth.busy}
        onClick={() => void (auth.signedIn ? auth.signOut() : auth.signIn())}
      >
        {auth.signedIn ? "Sign out" : "Sign in"}
      </button>
    </header>
  );
}
