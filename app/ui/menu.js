// Accessible dropdown actions menu: a trigger button that opens a list of action buttons.

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function menuHtml({ label, items }) {
  const rows = (items || [])
    .map((item) => {
      const cls = item.danger ? "menu__item menu__item--danger" : "menu__item";
      return `<button type="button" role="menuitem" class="${cls}" data-menu-action="${esc(item.action)}">${esc(item.text)}</button>`;
    })
    .join("");
  return `<div class="menu" data-menu><button type="button" class="button button--ghost button--sm menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(label)}">…</button><div class="menu__list" role="menu" hidden>${rows}</div></div>`;
}

export function nextItemIndex(current, key, count) {
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

const wired = new WeakSet();

function itemsOf(menu) {
  return [...menu.querySelectorAll(".menu__list [role='menuitem']")];
}

function setOpen(menu, open, focusTrigger) {
  const trigger = menu.querySelector(".menu__trigger");
  const list = menu.querySelector(".menu__list");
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

function isOpen(menu) {
  const list = menu.querySelector(".menu__list");
  return !!list && !list.hidden;
}

function closeOthers(root, except) {
  root.querySelectorAll("[data-menu]").forEach((menu) => {
    if (menu !== except && isOpen(menu)) setOpen(menu, false, false);
  });
}

export function init(root) {
  if (wired.has(root)) return;
  wired.add(root);

  root.addEventListener("click", (event) => {
    const target = event.target;
    const menu = target?.closest?.("[data-menu]");
    if (!menu) {
      closeOthers(root, null);
      return;
    }
    closeOthers(root, menu);
    if (target.closest(".menu__trigger")) {
      setOpen(menu, !isOpen(menu), false);
    } else if (target.closest("[data-menu-action]")) {
      setOpen(menu, false, false);
    }
  });

  root.addEventListener("keydown", (event) => {
    const menu = event.target?.closest?.("[data-menu]");
    if (!menu || !isOpen(menu)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(menu, false, true);
      return;
    }
    const items = itemsOf(menu);
    if (!items.length) return;
    const ownerDoc = menu.ownerDocument || document;
    const next = nextItemIndex(items.indexOf(ownerDoc.activeElement), event.key, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next].focus();
  });
}

if (typeof document !== "undefined") init(document);
