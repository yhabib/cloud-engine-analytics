import { raw, setHtml } from "./html.js";

const STATES = ["light", "dark", "system"];
const QUERY = "(prefers-color-scheme: dark)";
const LABELS = { light: "Light", dark: "Dark", system: "System" };
const ICONS = {
  light: raw(
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  ),
  dark: raw(
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  ),
  system: raw(
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  ),
};

export function readTheme(stored) {
  return STATES.includes(stored) ? stored : "light";
}

export function nextTheme(state) {
  return STATES[(STATES.indexOf(readTheme(state)) + 1) % STATES.length];
}

export function resolveTheme(state, systemIsDark) {
  const s = readTheme(state);
  if (s === "system") return systemIsDark ? "dark" : "light";
  return s;
}

export function mountTheme(button, { storage, matchMedia, root } = {}) {
  const store = storage === undefined ? globalThis.localStorage : storage;
  const mm = matchMedia ?? globalThis.matchMedia?.bind(globalThis);
  const html = root ?? globalThis.document?.documentElement;
  const query = mm ? mm(QUERY) : null;

  let state;
  try {
    state = readTheme(store?.getItem("theme"));
  } catch {
    state = "light";
  }

  function apply() {
    html.dataset.theme = resolveTheme(state, Boolean(query?.matches));
    const label = `Theme: ${LABELS[state]}`;
    setHtml(button, ICONS[state]);
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  }

  button.addEventListener("click", () => {
    state = nextTheme(state);
    try {
      store?.setItem("theme", state);
    } catch {
      // storage unavailable: the choice lasts for this page only
    }
    apply();
  });

  const onChange = () => {
    if (state === "system") apply();
  };
  if (query?.addEventListener) query.addEventListener("change", onChange);
  else query?.addListener?.(onChange);

  apply();
  return {
    get state() {
      return state;
    },
  };
}

if (typeof document !== "undefined") {
  for (const button of document.querySelectorAll("[data-theme-toggle]")) mountTheme(button);
}
