// The commands of the command palette and the match of a query. Pure: no DOM.
import { addSiteLink } from "./links.ts";
import { METRICS, RANGES, settingsPath, sitePath } from "./shared.ts";

export type PaletteCommand = {
  id: string;
  group: string;
  label: string;
  // A second, quiet text: the host of a site.
  hint?: string;
  // The single key of the same action.
  keys?: string;
  // More text that the query can match, not shown.
  words?: string;
  // A command with an address is a link; another one runs on the page.
  href?: string;
  current?: boolean;
};

export type PaletteContext = {
  page: "site" | "sites" | "settings";
  site: string | null;
  sites: readonly { site: string; host?: string }[];
  canister?: string;
  // The range and the comparison of the site page.
  range?: string;
  comparing?: boolean;
  // The titles of the panels on the page, in page order.
  panels: readonly string[];
  owner: boolean;
  // The visitor is signed in and is not an owner: Settings has nothing for them.
  viewer?: boolean;
  signedIn: boolean;
  docs: string;
};

const SETTINGS: readonly (readonly [string, string])[] = [
  ["sites-section", "Sites"],
  ["access-section", "Access"],
  ["goals-section", "Goals"],
  ["funnels-section", "Funnels"],
  ["canister-section", "Engine"],
];

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function buildCommands(ctx: PaletteContext): PaletteCommand[] {
  const { canister } = ctx;
  const out: PaletteCommand[] = [];
  for (const s of ctx.sites) {
    out.push({
      id: `site:${s.site}`,
      group: "Sites",
      label: s.site,
      hint: s.host,
      href: sitePath(s.site, { canister }),
      current: s.site === ctx.site,
    });
  }
  out.push({ id: "nav:sites", group: "Sites", label: "All sites", href: sitePath(null, { canister }) });
  if (ctx.owner) out.push({ id: "nav:add-site", group: "Sites", label: "Add a site", href: addSiteLink(canister) });

  if (ctx.page === "site") {
    for (const r of RANGES) {
      // The label of the control bar; "last 7 days" still finds it.
      out.push({
        id: `range:${r.id}`,
        group: "Period",
        label: r.short,
        words: r.label,
        keys: r.key,
        current: r.id === ctx.range,
      });
    }
    out.push({ id: "custom", group: "Period", label: "Custom range", keys: "U" });
    out.push({
      id: "compare",
      group: "Period",
      label: ctx.comparing ? "Stop the comparison" : "Compare with the period before",
      keys: "X",
    });
    out.push({ id: "filter", group: "Period", label: "Add a filter", keys: "F" });
    METRICS.forEach((m, i) => {
      out.push({ id: `metric:${m.id}`, group: "Metric", label: capital(m.unit), keys: String(i + 1) });
    });
  }
  ctx.panels.forEach((title, i) => {
    out.push({ id: `panel:${i}`, group: "On this page", label: title });
  });

  const settings = settingsPath(canister);
  for (const [id, label] of ctx.viewer ? [] : SETTINGS) {
    // On the settings page the section is on the page: the page scrolls to it.
    out.push({
      id: `settings:${id}`,
      group: "Settings",
      label,
      href: ctx.page === "settings" ? undefined : `${settings}#${id}`,
    });
  }

  out.push({ id: "theme", group: "App", label: "Change the theme" });
  if (ctx.page === "site") out.push({ id: "help", group: "App", label: "Keyboard shortcuts", keys: "?" });
  out.push({ id: "docs", group: "App", label: "Docs", href: ctx.docs });
  out.push(
    ctx.signedIn
      ? { id: "sign-out", group: "App", label: "Sign out" }
      : { id: "sign-in", group: "App", label: "Sign in" },
  );
  return out;
}

// 0: the label starts with the query. 1: a word of the label starts with it. 2: each word of the
// query is somewhere in the group, the label or the hint. null: no match.
function rank(command: PaletteCommand, words: string[], query: string): number | null {
  const label = command.label.toLowerCase();
  const text = `${command.group} ${label} ${command.hint ?? ""} ${command.words ?? ""}`.toLowerCase();
  if (!words.every((w) => text.includes(w))) return null;
  if (label.startsWith(query)) return 0;
  if (label.split(/[\s/.-]+/).some((part) => part.startsWith(query))) return 1;
  return 2;
}

// The commands that match, the best first. Equal ranks keep the order of the list. An empty query keeps all.
export function matchCommands(commands: readonly PaletteCommand[], query: string): PaletteCommand[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return [...commands];
  const words = q.split(" ");
  return commands
    .map((command, index) => ({ command, index, rank: rank(command, words, q) }))
    .filter((x): x is { command: PaletteCommand; index: number; rank: number } => x.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.command);
}

// Ctrl+K, or Cmd+K on Apple systems, with no other modifier.
export function isPaletteKey(e: {
  key?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): boolean {
  return (
    (e.metaKey === true || e.ctrlKey === true) && !e.altKey && !e.shiftKey && String(e.key ?? "").toLowerCase() === "k"
  );
}
