// Accessible dropdown actions menu: a trigger button that opens a list of action buttons.

import { html } from "./html.js";
import type { Html } from "./html.js";

export interface MenuItem {
  action: string;
  text: string;
  danger?: boolean;
}

export function menuHtml({ label, items }: { label: string; items?: MenuItem[] }): Html {
  const rows = (items || []).map((item) => {
    const cls = item.danger ? "menu__item menu__item--danger" : "menu__item";
    return html`<button type="button" role="menuitem" class="${cls}" data-menu-action="${item.action}">${item.text}</button>`;
  });
  return html`<div class="menu" data-menu><button type="button" class="button button--ghost button--sm menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="${label}">…</button><div class="menu__list" role="menu" hidden>${rows}</div></div>`;
}

export function nextItemIndex(current: number, key: string, count: number): number | null {
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

const wired = new WeakSet<object>();

function itemsOf(menu: Element): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>(".menu__list [role='menuitem']")];
}

function setOpen(menu: Element, open: boolean, focusTrigger: boolean): void {
  const trigger = menu.querySelector<HTMLElement>(".menu__trigger");
  const list = menu.querySelector<HTMLElement>(".menu__list");
  if (!trigger || !list) return;
  list.hidden = !open;
  trigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    const first = itemsOf(menu)[0];
    if (first) first.focus();
  } else if (focusTrigger) {
    trigger.focus();
  }
}

function isOpen(menu: Element): boolean {
  const list = menu.querySelector<HTMLElement>(".menu__list");
  return !!list && !list.hidden;
}

function closeOthers(root: ParentNode, except: Element | null): void {
  root.querySelectorAll("[data-menu]").forEach((menu) => {
    if (menu !== except && isOpen(menu)) setOpen(menu, false, false);
  });
}

export function init(root: Document): void {
  if (wired.has(root)) return;
  wired.add(root);

  root.addEventListener("click", (event: Event) => {
    const target = event.target as Element | null;
    const menu = target?.closest?.("[data-menu]");
    if (!menu) {
      closeOthers(root, null);
      return;
    }
    closeOthers(root, menu);
    if (target!.closest(".menu__trigger")) {
      setOpen(menu, !isOpen(menu), false);
    } else if (target!.closest("[data-menu-action]")) {
      setOpen(menu, false, false);
    }
  });

  root.addEventListener("keydown", (event: KeyboardEvent) => {
    const menu = (event.target as Element | null)?.closest?.("[data-menu]");
    if (!menu || !isOpen(menu)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(menu, false, true);
      return;
    }
    const items = itemsOf(menu);
    if (!items.length) return;
    const ownerDoc = menu.ownerDocument || document;
    const next = nextItemIndex(items.indexOf(ownerDoc.activeElement as HTMLElement), event.key, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next].focus();
  });
}

if (typeof document !== "undefined") init(document);
