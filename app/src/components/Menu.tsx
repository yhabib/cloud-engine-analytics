import type { ComponentChildren, Ref } from "preact";
import { useCallback, useEffect, useId, useRef, useState } from "preact/hooks";

export type MenuItem = {
  value: string;
  label: string;
  // A short text at the right, such as the value of a metric.
  note?: string;
  // The shortcut key shown at the right; also found by typing it.
  key?: string;
  // Items of different groups are told apart by a separator.
  group?: number | string;
  checked: boolean;
};

export type MenuHandle = { open(): void };

const GAP = 8;
const TYPE_AHEAD_MS = 700;

// The `beforetoggle` listener of a menu. It is hidden until it is measured and placed, so it never shows in the wrong
// place. Its `toggle` listener places it and shows it.
export function hideUntilPlaced(e: Event): void {
  if ((e as ToggleEvent).newState !== "open") return;
  const { style } = e.currentTarget as HTMLElement;
  style.visibility = "hidden";
  style.left = "0px";
  style.top = "0px";
}

// Puts a fixed box below the trigger, or above it when there is more room there,
// and keeps it inside the viewport: pulled left when it would pass the right edge,
// scrolled when it is taller than the room. A trigger in the right half of the page
// gets the right edges in line, so that the box opens into the page.
export function placeMenu(trigger: HTMLElement, menu: HTMLElement): void {
  const view = document.documentElement;
  const vw = view.clientWidth;
  const vh = view.clientHeight;
  const t = trigger.getBoundingClientRect();
  menu.style.maxWidth = `${Math.max(0, vw - 2 * GAP)}px`;
  menu.style.maxHeight = "";
  const width = menu.offsetWidth;
  const height = menu.scrollHeight;
  const below = vh - t.bottom - 2 * GAP;
  const above = t.top - 2 * GAP;
  const underneath = height <= below || below >= above;
  const room = Math.max(0, underneath ? below : above);
  const shown = Math.min(height, room);
  const start = t.left + t.width / 2 > vw / 2 ? t.right - width : t.left;
  const left = Math.max(GAP, Math.min(start, vw - width - GAP));
  const top = underneath ? t.bottom + GAP : t.top - GAP - shown;
  // Grows from the corner that stays near the trigger.
  const side = Math.abs(left + width - t.right) < Math.abs(left - t.left) ? "right" : "left";
  menu.style.transformOrigin = `${underneath ? "top" : "bottom"} ${side}`;
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(GAP, top)}px`;
  menu.style.maxHeight = `${room}px`;
}

export const Chevron = () => (
  <svg class="say-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path
      d="M2.5 4.5 6 8l3.5-3.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);

export function Menu(props: {
  items: MenuItem[];
  onPick: (value: string) => void;
  // The content of the trigger button.
  children: ComponentChildren;
  triggerClass?: string;
  // Gets `open()`, for a keyboard shortcut.
  handle?: Ref<MenuHandle>;
  // The name of the menu; the trigger text names it when missing.
  label?: string;
  caption?: string;
  disabled?: boolean;
}) {
  const { items, onPick, children, triggerClass = "say-tok", handle, label, caption, disabled } = props;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const typed = useRef({ text: "", at: 0 });

  const buttons = useCallback(
    () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])],
    [],
  );

  const show = useCallback(() => {
    const el = menu.current;
    if (el && !el.matches(":popover-open")) el.showPopover();
  }, []);

  useEffect(() => {
    if (!handle) return;
    const h: MenuHandle = { open: show };
    if (typeof handle === "function") handle(h);
    else handle.current = h;
    return () => {
      if (typeof handle === "function") handle(null);
      else handle.current = null;
    };
  }, [handle, show]);

  // The popover is closed by the browser (Escape, a click outside, another popover); follow it.
  useEffect(() => {
    const el = menu.current;
    if (!el) return;
    const onToggle = (e: Event) => {
      const next = (e as ToggleEvent).newState === "open";
      setOpen(next);
      if (!next) return;
      if (trigger.current) placeMenu(trigger.current, el);
      el.style.visibility = "";
      const all = buttons();
      (all.find((b) => b.getAttribute("aria-checked") === "true") ?? all[0])?.focus();
    };
    el.addEventListener("beforetoggle", hideUntilPlaced);
    el.addEventListener("toggle", onToggle);
    return () => {
      el.removeEventListener("beforetoggle", hideUntilPlaced);
      el.removeEventListener("toggle", onToggle);
    };
  }, [buttons]);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (trigger.current && menu.current) placeMenu(trigger.current, menu.current);
    };
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  const close = useCallback(() => {
    const el = menu.current;
    if (el?.matches(":popover-open")) el.hidePopover();
    trigger.current?.focus();
  }, []);

  const pick = useCallback(
    (value: string) => {
      close();
      onPick(value);
    },
    [close, onPick],
  );

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const all = buttons();
    if (all.length === 0) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % all.length;
    else if (e.key === "ArrowUp") next = at < 0 ? all.length - 1 : (at - 1 + all.length) % all.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = all.length - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    } else if (e.key === "Tab") {
      close();
      return;
    } else if ([...e.key].length === 1 && e.key !== " ") {
      // Type-ahead: the shortcut key of an item, else the start of its label.
      const now = Date.now();
      const state = typed.current;
      state.text = now - state.at > TYPE_AHEAD_MS ? e.key.toLowerCase() : state.text + e.key.toLowerCase();
      state.at = now;
      const byKey = state.text.length === 1 ? items.findIndex((i) => i.key?.toLowerCase() === state.text) : -1;
      const byLabel = items.findIndex((i, n) => n > at && i.label.toLowerCase().startsWith(state.text));
      const first = items.findIndex((i) => i.label.toLowerCase().startsWith(state.text));
      next = byKey >= 0 ? byKey : byLabel >= 0 ? byLabel : first;
      if (next < 0) next = null;
    }
    if (next === null) return;
    e.preventDefault();
    all[next]?.focus();
  };

  let previous: MenuItem | undefined;
  const rows = items.map((item) => {
    const separator =
      previous && previous.group !== undefined && item.group !== undefined && previous.group !== item.group;
    previous = item;
    return (
      <>
        {/* biome-ignore lint/a11y/useSemanticElements: the styled separator is a div of the menu */}
        {separator && <div class="pick-sep" role="separator" />}
        <button
          type="button"
          role="menuitemradio"
          class="pick-item"
          aria-checked={item.checked}
          tabIndex={-1}
          onClick={() => pick(item.value)}
        >
          <span class="pick-label">{item.label}</span>
          {item.note && <span class="pick-note">{item.note}</span>}
          {item.key && <kbd class="pick-key">{item.key}</kbd>}
        </button>
      </>
    );
  });

  return (
    <>
      <button
        type="button"
        ref={trigger}
        class={triggerClass}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        disabled={disabled}
        // popovertarget toggles the popover and keeps a click on the open trigger from reopening it.
        popovertarget={id}
      >
        {children}
        <Chevron />
      </button>
      {/* biome-ignore lint/a11y/useSemanticElements: a menu of radio items has no native element */}
      <div id={id} ref={menu} class="pick-menu" role="menu" aria-label={label} popover="auto" onKeyDown={onKeyDown}>
        {caption && (
          <div class="pick-caption" aria-hidden="true">
            {caption}
          </div>
        )}
        {rows}
      </div>
    </>
  );
}
