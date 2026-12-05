// @ts-check
// One menu at a time, opened below a button of the sentence.

/** @typedef {{ value: string, label: string, note?: string, key?: string, group?: string, checked: boolean }} MenuItem */

/** @type {{ button: Element, menu: HTMLElement, onDocClick: (e: Event) => void, doc: Document } | null} */
let current = null;

export function isMenuOpen() {
  return current !== null;
}

export function closeMenu() {
  if (!current) return;
  const { button, menu, onDocClick, doc } = current;
  current = null;
  button.setAttribute("aria-expanded", "false");
  doc.removeEventListener("click", onDocClick);
  menu.remove();
}

/**
 * @param {Document} doc
 * @param {MenuItem} item
 */
function itemElement(doc, item) {
  const el = doc.createElement("button");
  el.setAttribute("type", "button");
  el.setAttribute("role", "menuitemradio");
  el.setAttribute("aria-checked", item.checked ? "true" : "false");
  el.className = "pick-item";
  const label = doc.createElement("span");
  label.className = "pick-label";
  label.textContent = String(item.label);
  el.appendChild(label);
  if (item.note) {
    const note = doc.createElement("span");
    note.className = "pick-note";
    note.textContent = String(item.note);
    el.appendChild(note);
  }
  if (item.key) {
    const kbd = doc.createElement("kbd");
    kbd.className = "pick-key";
    kbd.textContent = String(item.key);
    el.appendChild(kbd);
  }
  return el;
}

/**
 * @param {Element} button (Element: main.js passes the result of querySelector)
 * @param {MenuItem[]} items
 * @param {((value: string) => void) | null | undefined} [onPick]
 */
export function openMenu(button, items, onPick) {
  if (current && current.button === button) return closeMenu();
  closeMenu();

  const doc = button.ownerDocument ?? globalThis.document;
  const menu = doc.createElement("div");
  menu.className = "pick-menu";
  menu.setAttribute("role", "menu");
  const els = items.map((item, i) => {
    const prev = items[i - 1];
    if (prev && prev.group != null && item.group != null && prev.group !== item.group) {
      const sep = doc.createElement("div");
      sep.className = "pick-sep";
      sep.setAttribute("role", "separator");
      menu.appendChild(sep);
    }
    const el = itemElement(doc, item);
    el.addEventListener("click", () => pick(item));
    menu.appendChild(el);
    return el;
  });

  /** @param {MenuItem} item */
  function pick(item) {
    closeMenu();
    /** @type {HTMLElement} */ (button).focus();
    onPick?.(item.value);
  }

  /** @param {number} step */
  function move(step) {
    const at = els.indexOf(/** @type {HTMLButtonElement} */ (doc.activeElement));
    const next = at < 0 ? (step > 0 ? 0 : els.length - 1) : (at + step + els.length) % els.length;
    els[next]?.focus();
  }

  menu.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter") {
      const at = els.indexOf(/** @type {HTMLButtonElement} */ (doc.activeElement));
      if (at >= 0) pick(items[at]);
    } else if (e.key === "Escape") {
      closeMenu();
      /** @type {HTMLElement} */ (button).focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });

  /** @param {Event} e */
  const onDocClick = (e) => {
    const t = /** @type {Node | null} */ (e.target);
    if (t && (t === button || button.contains?.(t) || menu.contains?.(t))) return;
    closeMenu();
  };

  button.setAttribute("aria-expanded", "true");
  current = { button, menu, onDocClick, doc };

  const win = doc.defaultView;
  const rect = button.getBoundingClientRect?.() ?? { left: 0, bottom: 0 };
  menu.style.left = `${rect.left + (win?.scrollX ?? 0)}px`;
  menu.style.top = `${rect.bottom + (win?.scrollY ?? 0) + 8}px`;
  doc.body.appendChild(menu);
  doc.addEventListener("click", onDocClick);

  (els.find((_, i) => items[i].checked) ?? els[0])?.focus();
}
