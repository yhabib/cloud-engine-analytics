import { raw, setHtml } from "./html.ts";

export type Theme = "light" | "dark" | "system";

export type ThemeButton = {
  innerHTML: string;
  setAttribute(name: string, value: string): void;
  addEventListener(type: string, listener: () => void): void;
};

export type MediaQueryLike = {
  readonly matches: boolean;
  addEventListener?(type: string, listener: () => void): void;
  addListener?(listener: () => void): void;
};

export type ThemeRoot = {
  dataset: Record<string, string | undefined>;
};

export type MountThemeOptions = {
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  matchMedia?: (query: string) => MediaQueryLike;
  root?: ThemeRoot;
};

export type MountedTheme = {
  readonly state: Theme;
};

const QUERY = "(prefers-color-scheme: dark)";
const LABELS: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };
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

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

export function readTheme(stored: unknown): Theme {
  return isTheme(stored) ? stored : "system";
}

// From "system", the first click always shows the other theme.
export function nextTheme(state: unknown, systemIsDark: boolean): Theme {
  const order: readonly Theme[] = systemIsDark ? ["system", "light", "dark"] : ["system", "dark", "light"];
  return order[(order.indexOf(readTheme(state)) + 1) % order.length];
}

export function resolveTheme(state: unknown, systemIsDark: boolean): "light" | "dark" {
  const s = readTheme(state);
  if (s === "system") return systemIsDark ? "dark" : "light";
  return s;
}

export function mountTheme(button: ThemeButton, { storage, matchMedia, root }: MountThemeOptions = {}): MountedTheme {
  const store = storage === undefined ? globalThis.localStorage : storage;
  const mm = matchMedia ?? globalThis.matchMedia?.bind(globalThis);
  const html = root ?? globalThis.document?.documentElement;
  const query = mm ? mm(QUERY) : null;

  let state: Theme;
  try {
    state = readTheme(store?.getItem("theme"));
  } catch {
    state = "system";
  }

  function apply(): void {
    if (html) html.dataset.theme = resolveTheme(state, Boolean(query?.matches));
    const label = `Theme: ${LABELS[state]}`;
    setHtml(button, ICONS[state]);
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  }

  button.addEventListener("click", () => {
    state = nextTheme(state, Boolean(query?.matches));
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
    get state(): Theme {
      return state;
    },
  };
}

if (typeof document !== "undefined") {
  for (const button of document.querySelectorAll("[data-theme-toggle]")) mountTheme(button);
}
