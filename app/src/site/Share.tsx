import { useCallback, useEffect, useId, useRef, useState } from "preact/hooks";
import { placeMenu } from "../components/Menu.tsx";
import { settingsPath } from "../lib/shared.ts";
import type { SiteState } from "./types.ts";

type Picture = typeof import("./share-picture.ts");
type Action = "link" | "summary" | "picture" | "download";

const SHOWN_MS = 2000;
const NO_REPORT = "The page has no report to share.";

const canCopyPicture = () => typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";

// The Share button of the control row and its menu: the link, the summary and the picture of the view on the page.
export function Share({ state }: { state: SiteState }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const picture = useRef<Promise<Picture> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  // The action that just ran and its result, for 2 seconds.
  const [done, setDone] = useState<{ action: Action; text: string } | null>(null);

  // The picture code loads on the first open of the menu.
  const load = useCallback(() => {
    picture.current ??= import("./share-picture.ts");
    return picture.current;
  }, []);

  // Under the button, with the right edges in line: the button is the last control of the row.
  const place = useCallback(() => {
    const button = trigger.current;
    const el = menu.current;
    if (!button || !el) return;
    placeMenu(button, el);
    el.style.left = `${Math.max(8, button.getBoundingClientRect().right - el.offsetWidth)}px`;
  }, []);

  const items = useCallback(() => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])], []);

  useEffect(() => {
    const el = menu.current;
    if (!el) return;
    const onBefore = (e: Event) => {
      if ((e as ToggleEvent).newState !== "open") return;
      // Hidden until it is placed, so it never shows in the wrong place.
      el.style.visibility = "hidden";
    };
    const onToggle = (e: Event) => {
      const next = (e as ToggleEvent).newState === "open";
      setOpen(next);
      if (!next) return;
      load().catch(() => {});
      place();
      el.style.visibility = "";
      items()[0]?.focus();
    };
    el.addEventListener("beforetoggle", onBefore);
    el.addEventListener("toggle", onToggle);
    return () => {
      el.removeEventListener("beforetoggle", onBefore);
      el.removeEventListener("toggle", onToggle);
    };
  }, [items, load, place]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, place]);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [done]);

  const close = () => {
    if (menu.current?.matches(":popover-open")) menu.current.hidePopover();
    trigger.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = (at + 1) % all.length;
    else if (e.key === "ArrowUp") next = (at - 1 + all.length) % all.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = all.length - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (next === null) return;
    e.preventDefault();
    all[next]?.focus();
  };

  const run = async (action: Action) => {
    try {
      if (action === "link") await navigator.clipboard.writeText(location.href);
      else {
        const lib = await load();
        const data = lib.shareData(state);
        if (!data) throw new Error(NO_REPORT);
        if (action === "summary") await navigator.clipboard.writeText(data.summary);
        else if (action === "picture") {
          // The promise keeps the write inside the click for a browser that asks for it.
          await navigator.clipboard.write([new ClipboardItem({ "image/png": lib.drawCard(data.card) })]);
        } else {
          const url = URL.createObjectURL(await lib.drawCard(data.card));
          const link = document.createElement("a");
          link.href = url;
          link.download = data.fileName;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      }
      setDone({ action, text: action === "download" ? "Downloaded" : "Copied" });
    } catch {
      setDone({ action, text: action === "download" ? "Not downloaded" : "Not copied" });
    }
  };

  const item = (action: Action, label: string) => (
    <button
      type="button"
      role="menuitem"
      class="pick-item"
      tabIndex={-1}
      data-share={action}
      onClick={() => run(action)}
    >
      <span class="pick-label">{done?.action === action ? done.text : label}</span>
    </button>
  );

  return (
    <>
      <button
        type="button"
        ref={trigger}
        class="tool-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        title="Share this view"
        disabled={state.stats === null}
        popovertarget={id}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M8 10V2.500M5 5l3-3 3 3M3 9.500v3a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3" />
        </svg>
        <span class="tool-btn-text">Share</span>
      </button>
      <div id={id} ref={menu} class="pick-menu share-menu" popover="auto">
        <div role="menu" aria-label="Share" tabIndex={-1} onKeyDown={onKeyDown}>
          {item("link", "Copy link")}
          {item("summary", "Copy summary")}
          {canCopyPicture() && item("picture", "Copy picture")}
          {item("download", "Download picture")}
        </div>
        <span class="visually-hidden" role="status">
          {done?.text}
        </span>
        {state.isPublic !== null && (
          <p class="share-status" data-share-status>
            {state.isPublic ? "Public: anyone with this link can read." : "Private: only owners and viewers can read."}
            {state.owner && (
              <>
                {" "}
                <a href={settingsPath(state.canister)}>Settings</a>
              </>
            )}
          </p>
        )}
      </div>
    </>
  );
}
