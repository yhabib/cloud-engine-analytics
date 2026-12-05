// @ts-check
// Keyboard shortcuts of the dashboard and the help panel that lists them.
import { html, raw, setHtml } from "@cloud-engine-analytics/shared/ui/html.js";

const KEYS = {
  s: "site",
  c: "metric",
  r: "realtime",
  d: "today",
  e: "yesterday",
  w: "7d",
  t: "30d",
  m: "mtd",
  l: "12m",
  u: "custom",
  1: "7d",
  2: "30d",
  3: "12m",
  arrowleft: "prev",
  arrowright: "next",
  escape: "escape",
  "?": "help",
  "/": "search",
};

/** @param {any} target a DOM element, or a plain object in tests (any: duck-typed) */
function isTextTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable === true) return true;
  const attr = typeof target.getAttribute === "function" ? target.getAttribute("contenteditable") : null;
  return attr !== null && attr !== undefined && attr !== "false";
}

const STORE_KEY = "dash-shortcuts";
let singleKeys = true;

/**
 * @param {KeyboardEvent} event
 * @param {{ singleKeys?: boolean }} [options]
 */
export function shortcutOf(event, { singleKeys: option } = {}) {
  if (!event || event.defaultPrevented) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (isTextTarget(event.target)) return null;
  const key = String(event.key ?? "").toLowerCase();
  if (!(option ?? singleKeys) && [...String(event.key ?? "")].length === 1) return null;
  return Object.hasOwn(KEYS, key) ? /** @type {Record<string, string>} */ (KEYS)[key] : null;
}

/** @type {[string, string[]][]} */
const ROWS = [
  ["Change the site", ["S"]],
  ["Change the metric", ["C"]],
  ["Realtime, today, yesterday", ["R", "D", "E"]],
  ["Last 7 days, last 30 days", ["W", "T"]],
  ["Month to date, last 12 months", ["M", "L"]],
  ["Last 7 days, 30 days, 12 months", ["1", "2", "3"]],
  ["Custom range", ["U"]],
  ["Read one bar", ["←", "→"]],
  ["Back to the total", ["Esc"]],
  ["Search sites", ["/"]],
  ["Show this list", ["?"]],
];

/** @param {boolean} on */
function helpHtml(on) {
  const rows = ROWS.map(
    ([label, keys]) => html`<dt>${label}</dt><dd>${keys.map((k) => html`<kbd class="keys-key">${k}</kbd>`)}</dd>`,
  );
  return html`<h3 class="keys-title">Keyboard shortcuts</h3><dl class="keys-list">${rows}</dl><label class="keys-switch"><input type="checkbox" role="switch" class="switch" data-keys-switch${on ? raw(" checked") : ""}> Single-key shortcuts</label>`;
}

/**
 * @param {HTMLElement} button
 * @param {HTMLElement} panel
 * @param {{ storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null }} [options]
 */
export function mountHelp(button, panel, { storage } = {}) {
  const store = storage === undefined ? globalThis.localStorage : storage;
  try {
    singleKeys = store?.getItem(STORE_KEY) !== "off";
  } catch {
    singleKeys = true;
  }
  setHtml(panel, helpHtml(singleKeys));
  panel.classList?.add("keys-panel");
  button.classList?.add("keys-btn");
  button.classList?.add("keys-btn--help");
  panel.addEventListener("change", (e) => {
    if (typeof (/** @type {HTMLInputElement | null} */ (e.target)?.checked) !== "boolean") return;
    singleKeys = /** @type {HTMLInputElement} */ (e.target).checked;
    try {
      if (singleKeys) store?.removeItem(STORE_KEY);
      else store?.setItem(STORE_KEY, "off");
    } catch {
      // storage unavailable: the choice lasts for this page only
    }
  });
  panel.hidden = true;
  button.setAttribute("aria-expanded", "false");

  const isOpen = () => panel.hidden === false;
  /** @param {boolean} [open] */
  function toggle(open) {
    const next = open === undefined ? !isOpen() : Boolean(open);
    panel.hidden = !next;
    button.setAttribute("aria-expanded", String(next));
  }

  button.addEventListener("click", () => toggle());
  const doc = button.ownerDocument ?? globalThis.document;
  doc?.addEventListener("click", (e) => {
    if (!isOpen()) return;
    const t = /** @type {Node | null} */ (e.target);
    if (t && (t === button || t === panel || button.contains?.(t) || panel.contains?.(t))) return;
    toggle(false);
  });

  return { toggle, isOpen };
}
