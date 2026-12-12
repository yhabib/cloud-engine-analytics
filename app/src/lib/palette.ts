// The command palette's command list. Pure module, no DOM, no preact.
import { filterLabel } from "./filters.ts";
import { type Filter, type FilterDimension, METRICS, RANGES, type Row } from "./shared.ts";

export type PaletteGroup = "Period" | "Metric" | "Compare with" | "Filter" | "Sites" | "View";
export type PaletteCommand = {
  id: string;
  group: PaletteGroup;
  label: string;
  hint?: string;
  key?: string;
  always?: boolean;
  run: () => void;
};
export type PaletteFilterRows = { dimension: FilterDimension; keys: readonly string[] }[];
export type PaletteInput = {
  site: string | null;
  sites: readonly string[];
  range: string;
  metric: string;
  compare: boolean | null;
  filters: readonly Filter[];
  rows: PaletteFilterRows;
  actions: {
    selectSite(id: string): void;
    allSites(): void;
    selectRange(id: string): void;
    selectMetric(id: string): void;
    setCompare?(on: boolean): void;
    setFilter(filter: Filter): void;
    clearFilters(): void;
    toggleTheme(): void;
  };
};

type Lists = { paths: Row[]; referrers: Row[]; countries: Row[]; browsers: Row[] };

// The top keys of each list of the loaded report.
export function filterRowsOf(stats: Lists | null, limit = 6): PaletteFilterRows {
  if (!stats) return [];
  const lists: [FilterDimension, Row[]][] = [
    ["path", stats.paths],
    ["referrer", stats.referrers],
    ["country", stats.countries],
    ["browser", stats.browsers],
  ];
  return lists
    .filter(([, rows]) => rows.length > 0)
    .map(([dimension, rows]) => ({ dimension, keys: rows.slice(0, limit).map((r) => r.key) }));
}

export function paletteCommands(input: PaletteInput): PaletteCommand[] {
  const { site, sites, range, metric, compare, filters, rows, actions } = input;
  const out: PaletteCommand[] = [];
  const current = (on: boolean) => (on ? "Current" : undefined);
  if (site !== null) {
    for (const r of RANGES) {
      out.push({
        id: `range:${r.id}`,
        group: "Period",
        label: r.label,
        hint: current(r.id === range),
        key: r.key,
        run: () => actions.selectRange(r.id),
      });
    }
    for (const m of METRICS) {
      out.push({
        id: `metric:${m.id}`,
        group: "Metric",
        label: m.unit.charAt(0).toUpperCase() + m.unit.slice(1),
        hint: current(m.id === metric),
        run: () => actions.selectMetric(m.id),
      });
    }
    const setCompare = actions.setCompare;
    if (compare !== null && setCompare) {
      out.push({
        id: "compare:previous",
        group: "Compare with",
        label: "Previous period",
        run: () => setCompare(true),
      });
      out.push({ id: "compare:off", group: "Compare with", label: "No comparison", run: () => setCompare(false) });
    }
    for (const { dimension, keys } of rows) {
      for (const key of keys) {
        const filter: Filter = { dimension, keys: [key] };
        const l = filterLabel(filter);
        out.push({
          id: `filter:${dimension}:${key}`,
          group: "Filter",
          label: `${l.dimension} is ${l.key}`,
          run: () => actions.setFilter(filter),
        });
      }
    }
    if (filters.length > 0) {
      out.push({
        id: "filter:clear",
        group: "Filter",
        label: "Clear the filters",
        always: true,
        run: () => actions.clearFilters(),
      });
    }
  }
  for (const id of sites) {
    if (id !== site) out.push({ id: `site:${id}`, group: "Sites", label: id, run: () => actions.selectSite(id) });
  }
  out.push({ id: "sites:all", group: "Sites", label: "All sites", run: () => actions.allSites() });
  out.push({ id: "view:theme", group: "View", label: "Switch the theme", run: () => actions.toggleTheme() });
  return out;
}

export function matchCommands(commands: readonly PaletteCommand[], query: string): PaletteCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return commands.filter((c) => c.group !== "Filter" || c.always);
  const words = q.split(/\s+/);
  return commands.filter((c) => {
    const text = `${c.group} ${c.label} ${c.hint ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
