// The commands of the "Jump to" palette and the match of a query. Pure module, no DOM.
import { filterLabel } from "./filters.ts";
import { type Filter, type FilterDimension, METRICS, RANGES } from "./shared.ts";
import type { SiteStats } from "../site/types.ts";

export type PaletteAct =
  | { kind: "site"; site: string }
  | { kind: "sites" }
  | { kind: "range"; id: string }
  | { kind: "metric"; id: string }
  | { kind: "compare"; on: boolean }
  | { kind: "filter"; filter: Filter }
  | { kind: "clear" }
  | { kind: "theme" };

export type PaletteCommand = {
  group: string;
  label: string;
  hint?: string;
  key?: string;
  act: PaletteAct;
  always?: boolean;
};

export type PaletteContext = {
  sites: { site: string; host?: string }[];
  // Only on the site page.
  view?: { range: string; metric: string; compared: boolean; filters: Filter[]; stats: SiteStats | null };
};

const FILTER_ROWS = 6;
const VALUES: [FilterDimension, "paths" | "referrers" | "browsers" | "oses" | "devices"][] = [
  ["path", "paths"],
  ["referrer", "referrers"],
  ["browser", "browsers"],
  ["os", "oses"],
  ["device", "devices"],
];

export function paletteCommands(ctx: PaletteContext): PaletteCommand[] {
  const out: PaletteCommand[] = [];
  const { view } = ctx;
  if (view) {
    for (const r of RANGES) out.push({ group: "Period", label: r.label, key: r.key, act: { kind: "range", id: r.id } });
    for (const m of METRICS) {
      out.push({
        group: "Metric",
        label: (m.unit[0]?.toUpperCase() ?? "") + m.unit.slice(1),
        act: { kind: "metric", id: m.id },
      });
    }
    const live = view.range === "realtime";
    if (!live) {
      out.push({ group: "Compare with", label: "Previous period", act: { kind: "compare", on: true } });
      out.push({ group: "Compare with", label: "No comparison", act: { kind: "compare", on: false } });
      for (const [dimension, rows] of VALUES) {
        for (const row of view.stats?.[rows].slice(0, FILTER_ROWS) ?? []) {
          const filter: Filter = { dimension, keys: [row.key] };
          const { dimension: name, key } = filterLabel(filter);
          out.push({ group: "Filter", label: `${name} is ${key}`, act: { kind: "filter", filter } });
        }
      }
      if (view.filters.length > 0) {
        out.push({ group: "Filter", label: "Clear the filters", act: { kind: "clear" }, always: true });
      }
    }
  }
  for (const s of ctx.sites) {
    out.push({ group: "Sites", label: s.site, hint: s.host, act: { kind: "site", site: s.site } });
  }
  out.push({ group: "Sites", label: "All sites", act: { kind: "sites" } });
  out.push({ group: "View", label: "Switch the theme", act: { kind: "theme" } });
  return out;
}

export function matchCommands(all: PaletteCommand[], query: string): PaletteCommand[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return all.filter((c) => c.group !== "Filter" || c.always);
  return all.filter((c) => {
    const text = `${c.group} ${c.label} ${c.hint ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
