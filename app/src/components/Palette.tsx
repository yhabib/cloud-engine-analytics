import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { docsUrl } from "../lib/docs-url.ts";
import { buildCommands, matchCommands, type PaletteCommand, type PaletteContext } from "../lib/palette.ts";
import { readHint } from "../lib/hints.ts";
import type { FullClient } from "../lib/shared.ts";
import { type OverviewState, useOverview } from "../sites/useOverview.ts";
import type { AuthState } from "./useAuth.ts";

export type PaletteProps = {
  onClose: () => void;
  page: PaletteContext["page"];
  site?: string | null;
  canister?: string;
  range?: string;
  comparing?: boolean;
  auth: AuthState;
  client: FullClient | null;
  // The sites of the page, when the page has them; else the palette loads them.
  overview?: OverviewState;
  // A site of the list was picked with a plain press; without it the palette follows the link.
  onSite?: (site: string) => void;
  // A command of the page: a range, a metric, the filter menu and so on.
  onRun?: (id: string) => void;
};

const PANELS = "#report :is(h2, .panel-title), .settings-main h2";

// The panels with a title on the page, found when the palette opens.
function panelsOnPage(): { title: string; el: HTMLElement }[] {
  const out: { title: string; el: HTMLElement }[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(PANELS)) {
    const title = el.textContent?.trim() ?? "";
    if (title && el.offsetParent !== null && !out.some((p) => p.title === title)) out.push({ title, el });
  }
  return out;
}

function reveal(el: HTMLElement | null | undefined) {
  if (!el) return;
  const target = el.closest<HTMLElement>("section") ?? el;
  target.scrollIntoView({ block: "start" });
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

// The command palette: one field that finds sites, periods, panels and settings. Loaded on the first open.
export function Palette(props: PaletteProps) {
  const { onClose, page, site = null, canister, range, comparing, auth, client, overview, onSite, onRun } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [panels] = useState(page === "settings" ? [] : panelsOnPage);

  const own = useOverview(overview ? null : client, auth.signedIn);
  const state = overview ?? own.state;
  const sites = useMemo(
    () =>
      state.status === "ready"
        ? state.sites.map((s) => ({ site: s.site, host: state.hosts[s.site] }))
        : state.status === "loading-overview"
          ? state.ids.map((id) => ({ site: id }))
          : [],
    [state],
  );
  const owner = "owner" in state && state.owner;
  const viewer = auth.signedIn && readHint("viewer");

  const commands = useMemo(
    () =>
      buildCommands({
        page,
        site,
        sites,
        canister,
        range,
        comparing,
        panels: panels.map((p) => p.title),
        owner,
        viewer,
        signedIn: auth.signedIn,
        docs: docsUrl(),
      }),
    [page, site, sites, canister, range, comparing, panels, owner, viewer, auth.signedIn],
  );
  const shown = useMemo(() => matchCommands(commands, query), [commands, query]);
  const at = Math.min(active, Math.max(shown.length - 1, 0));

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  // The list scrolls with the arrow keys.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at, shown]);

  // The browser sends the `close` event later than it closes the dialog, and a Ctrl+K can come between them.
  // So the page gets the closed state at once. The element closes first: that gives the focus back.
  const close = () => {
    dialog.current?.close();
    onClose();
  };

  const run = (command: PaletteCommand, newTab: boolean) => {
    const { id, href } = command;
    if (href && newTab) {
      window.open(href, "_blank", "noopener");
      return;
    }
    close();
    if (id.startsWith("site:") && onSite) onSite(id.slice(5));
    else if (id === "docs") window.open(href, "_blank", "noopener");
    else if (href) location.assign(href);
    else if (id.startsWith("panel:")) reveal(panels[Number(id.slice(6))]?.el);
    else if (id.startsWith("settings:")) reveal(document.getElementById(id.slice(9)));
    else if (id === "theme") document.querySelector<HTMLElement>("[data-theme-toggle]")?.click();
    else if (id === "sign-in") void auth.signIn();
    else if (id === "sign-out") void auth.signOut();
    else onRun?.(id);
  };

  const onKey = (e: KeyboardEvent) => {
    const last = shown.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowDown") next = at >= last ? 0 : at + 1;
    else if (e.key === "ArrowUp") next = at <= 0 ? last : at - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Enter") {
      e.preventDefault();
      const command = shown[at];
      if (command) run(command, e.metaKey || e.ctrlKey);
      return;
    }
    if (next === null || last < 0) return;
    e.preventDefault();
    setActive(next);
  };

  const optionId = (i: number) => `${listId}-${i}`;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes it; Escape closes it natively
    <dialog
      ref={dialog}
      class="palette"
      aria-label="Jump to"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // The late event of a palette that is gone must not close the next one.
      onClose={() => dialog.current && onClose()}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div class="pick-search palette-search">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" stroke-linecap="round" />
        </svg>
        <input
          type="text"
          role="combobox"
          placeholder="Search sites, periods and settings"
          aria-label="Jump to"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown.length ? optionId(at) : undefined}
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          enterkeyhint="go"
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onKey}
        />
        <button type="button" class="palette-close" onClick={close}>
          Close
        </button>
      </div>
      <div class="palette-list" id={listId} ref={list} role="listbox" aria-label="Commands">
        {shown.map((command, i) => (
          <>
            {/* With a query the list is in rank order, so the group is on each row. */}
            {!query.trim() && command.group !== shown[i - 1]?.group && (
              <div class="palette-group" role="presentation">
                {command.group}
              </div>
            )}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the field has the focus and handles the keys */}
            {/* biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus (aria-activedescendant) */}
            <div
              key={command.id}
              id={optionId(i)}
              class="palette-item"
              role="option"
              aria-selected={i === at}
              onPointerMove={() => i !== at && setActive(i)}
              onClick={(e) => run(command, e.metaKey || e.ctrlKey)}
            >
              <span class="palette-label">
                {command.label}
                {command.hint && <small>{command.hint}</small>}
              </span>
              {command.current && <span class="palette-note">Current</span>}
              {query.trim() && <span class="palette-note">{command.group}</span>}
              {command.keys && <kbd class="keys-key">{command.keys}</kbd>}
            </div>
          </>
        ))}
        {shown.length === 0 && <p class="pick-empty">Nothing matches “{query.trim()}”.</p>}
      </div>
      <p class="palette-foot" aria-hidden="true">
        <kbd class="keys-key">↑</kbd>
        <kbd class="keys-key">↓</kbd> to move <kbd class="keys-key">↵</kbd> to open <kbd class="keys-key">Esc</kbd> to
        close
      </p>
    </dialog>
  );
}
