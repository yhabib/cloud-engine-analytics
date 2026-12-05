// Keyboard shortcuts of the dashboard and the help panel that lists them.
import { html, setHtml } from "../ui/html.js";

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
  1: "7d",
  2: "30d",
  3: "12m",
  arrowleft: "prev",
  arrowright: "next",
  escape: "escape",
  "?": "help",
  "/": "search",
};

function isTextTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable === true) return true;
  const attr = typeof target.getAttribute === "function" ? target.getAttribute("contenteditable") : null;
  return attr !== null && attr !== undefined && attr !== "false";
}

export function shortcutOf(event) {
  if (!event || event.defaultPrevented) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (isTextTarget(event.target)) return null;
  const key = String(event.key ?? "").toLowerCase();
  return Object.hasOwn(KEYS, key) ? KEYS[key] : null;
}

const ROWS = [
  ["Change the site", ["S"]],
  ["Change the metric", ["C"]],
  ["Realtime, today, yesterday", ["R", "D", "E"]],
  ["Last 7 days, last 30 days", ["W", "T"]],
  ["Month to date, last 12 months", ["M", "L"]],
  ["Last 7 days, 30 days, 12 months", ["1", "2", "3"]],
  ["Read one bar", ["←", "→"]],
  ["Back to the total", ["Esc"]],
  ["Search sites", ["/"]],
  ["Show this list", ["?"]],
];

function helpHtml() {
  const rows = ROWS.map(
    ([label, keys]) =>
      html`<dt>${label}</dt><dd>${keys.map((k) => html`<kbd class="keys-key">${k}</kbd>`)}</dd>`,
  );
  return html`<h3 class="keys-title">Keyboard shortcuts</h3><dl class="keys-list">${rows}</dl>`;
}

export function mountHelp(button, panel) {
  setHtml(panel, helpHtml());
  panel.classList?.add("keys-panel");
  button.classList?.add("keys-btn");
  panel.hidden = true;
  button.setAttribute("aria-expanded", "false");

  const isOpen = () => panel.hidden === false;
  function toggle(open) {
    const next = open === undefined ? !isOpen() : Boolean(open);
    panel.hidden = !next;
    button.setAttribute("aria-expanded", String(next));
  }

  button.addEventListener("click", () => toggle());
  const doc = button.ownerDocument ?? globalThis.document;
  doc?.addEventListener("click", (e) => {
    if (!isOpen()) return;
    const t = e.target;
    if (t && (t === button || t === panel || button.contains?.(t) || panel.contains?.(t))) return;
    toggle(false);
  });

  return { toggle, isOpen };
}
