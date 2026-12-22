import type { FilterOp } from "@cloud-engine-analytics/shared/api-types.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { placeMenu } from "../components/Menu.tsx";
import { countryPlaces, filterSource } from "../lib/countries.ts";
import {
  DIMENSION_LABELS,
  type FilterValue,
  keyText,
  matchKeys,
  MAX_FILTER_KEYS,
  opText,
  valuesOf,
} from "../lib/filters.ts";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import type { SiteActions, SiteState } from "./types.ts";

const MENU_DIMS: readonly Exclude<FilterDimension, `prop:${string}`>[] = [
  "path",
  "entryPage",
  "referrer",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "ref",
  "country",
  "language",
  "browser",
  "os",
  "device",
];
const MENU_LABELS: Partial<Record<FilterDimension, string>> = {
  referrer: "Source",
  utmSource: "Campaign source",
  utmMedium: "Campaign medium",
  utmCampaign: "Campaign name",
};

const OPS: readonly FilterOp[] = ["is", "isNot", "contains"];
// Dimensions whose shown text is a display name rather than the raw key use the loaded-values helper for contains.
const isNamed = (d: FilterDimension) => d === "country" || d === "timeZone" || d === "device" || d === "language";

const int = (n: number) => n.toLocaleString("en-US");

export function FilterMenu(props: {
  anchor: HTMLElement;
  dimension: FilterDimension | null;
  state: SiteState;
  actions: SiteActions;
  onClose: () => void;
}) {
  const { anchor, state, actions } = props;
  const { stats } = state;
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const closed = useRef(false);
  // A tick reloads the report, and the reloaded report lists only the filtered values:
  // the menu keeps the values it first saw, and its own filters until the report catches up.
  const seen = useRef(new Map<string, FilterValue[]>());
  const [local, setLocal] = useState<Filter[] | null>(null);
  const filters = local ?? state.filters;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new filter list from the report ends the local one
  useEffect(() => setLocal(null), [state.filters]);
  const closing = useRef(props.onClose);
  closing.current = props.onClose;

  // The source of the countries at the first report that the menu sees. It stays while the menu is open: a tick
  // changes the filters at once and the report later, and the entry of the countries must not change between the two.
  // A chip opens its own filter: with a country and a time zone filter at the same time, the chip names the source.
  const source = useRef<FilterDimension | null>(
    props.dimension === "timeZone" || props.dimension === "country" ? props.dimension : null,
  );
  // Each country filter shows in its own entry, also a filter on "Unknown" alone.
  const forced = state.filters.some((f) => f.dimension === "country") ? "ip" : filterSource(state.filters);
  if (!source.current && stats) source.current = countryPlaces(stats, forced).source === "ip" ? "country" : "timeZone";
  // Before the first report, an active country filter names its source.
  const country = source.current ?? (forced === "ip" ? "country" : "timeZone");
  const entries = useMemo(() => {
    const list: [FilterDimension, string][] = MENU_DIMS.map((d) => [
      d === "country" ? country : d,
      MENU_LABELS[d] ?? DIMENSION_LABELS[d],
    ]);
    if (state.goals.data) list.push(["goal", DIMENSION_LABELS.goal]);
    list.push(["event", DIMENSION_LABELS.event]);
    for (const p of state.eventProps.data?.props ?? []) list.push([`prop:${p.name}`, p.name]);
    return list;
  }, [country, state.goals.data, state.eventProps.data]);

  const first = props.dimension === "timeZone" || props.dimension === "country" ? country : (props.dimension ?? "path");
  const initial = state.filters.find((f) => f.dimension === first);
  const [dim, setDim] = useState<FilterDimension>(first);
  const [op, setOp] = useState<FilterOp>(initial?.op ?? "is");
  const [text, setText] = useState(initial?.op === "contains" ? (initial.keys[0] ?? "") : "");
  // The picked entry of the countries follows the source, which the first report can change.
  const at = dim === "timeZone" || dim === "country" ? country : dim;
  const [curDim, curLabel] = entries.find((e) => e[0] === at) ?? entries[0];
  const noun = curDim.startsWith("prop:") ? curLabel : curLabel.toLowerCase();
  const own = filters.find((f) => f.dimension === curDim);
  const sameOp = own !== undefined && (own.op ?? "is") === op;
  const ownKeys = sameOp ? own.keys : [];
  const mono = dim === "path" || dim === "entryPage" || dim === "event";
  const picking = op !== "contains";
  const realContains = !isNamed(curDim);

  let values = seen.current.get(curDim);
  if (!values) {
    values = valuesOf({ stats, goals: state.goals.data, props: state.eventProps.data }, curDim);
    if (values.length > 0) seen.current.set(curDim, values);
  }
  const matched = matchKeys(values, text);
  // The keys of the filter that the loaded report does not list, so that they can be removed.
  const missing: FilterValue[] = ownKeys
    .filter((k) => !values.some((v) => v.keys.includes(k)))
    .map((k) => ({ id: k, label: keyText(curDim, k), keys: [k], visitors: Number.NaN }));
  const rows = picking ? [...matchKeys(missing, text).values, ...matched.values] : [];
  const used = matched.keys.slice(0, MAX_FILTER_KEYS);

  const close = () => {
    const el = root.current;
    if (el?.matches(":popover-open")) el.hidePopover();
  };
  const change = (keys: string[], nextOp: FilterOp = op) => {
    const next: Filter | null =
      keys.length > 0
        ? nextOp === "is"
          ? { dimension: curDim, keys }
          : { dimension: curDim, keys, op: nextOp }
        : null;
    setLocal([...filters.filter((f) => f.dimension !== curDim), ...(next ? [next] : [])]);
    if (next) actions.setFilter(next);
    else actions.removeFilter(curDim);
  };
  const apply = (keys: string[], nextOp: FilterOp = op) => {
    change(keys, nextOp);
    close();
  };
  const pressed = (v: FilterValue) => v.keys.every((k) => ownKeys.includes(k));
  const toggle = (v: FilterValue) => {
    const keys = pressed(v) ? ownKeys.filter((k) => !v.keys.includes(k)) : [...ownKeys, ...v.keys];
    change(keys);
  };

  // Shown on mount; the browser closes it (Escape, a click outside) and the toggle event tells.
  useEffect(() => {
    const el = root.current as HTMLDivElement;
    const onBefore = (e: Event) => {
      if ((e as ToggleEvent).newState !== "open") return;
      el.style.visibility = "hidden";
      el.style.left = "0px";
      el.style.top = "0px";
    };
    const onToggle = (e: Event) => {
      if ((e as ToggleEvent).newState === "open") {
        placeMenu(anchor, el);
        el.style.visibility = "";
        search.current?.focus();
      } else if (!closed.current) {
        closed.current = true;
        anchor.focus();
        closing.current();
      }
    };
    el.addEventListener("beforetoggle", onBefore);
    el.addEventListener("toggle", onToggle);
    el.showPopover();
    const place = () => placeMenu(anchor, el);
    window.addEventListener("resize", place);
    return () => {
      el.removeEventListener("beforetoggle", onBefore);
      el.removeEventListener("toggle", onToggle);
      window.removeEventListener("resize", place);
      if (el.matches(":popover-open")) el.hidePopover();
    };
  }, [anchor]);

  const shown = text.trim();
  const count = matched.values.length;
  const canContains = realContains ? shown.length > 0 && shown.length <= 100 : count > 0;

  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (op === "contains") {
      if (canContains) apply(realContains ? [shown] : used, realContains ? "contains" : "is");
    } else if (rows[0]) {
      apply(rows[0].keys);
    }
  };

  return (
    <div ref={root} class="pick-menu filter-menu" popover="auto" role="dialog" aria-label="Filter">
      <div class="fm-dims" role="tablist" aria-label="Filter by">
        {entries.map(([d, label]) => (
          <button
            type="button"
            role="tab"
            class={filters.some((f) => f.dimension === d) ? "has" : undefined}
            aria-selected={d === curDim}
            onClick={() => {
              const c = filters.find((f) => f.dimension === d);
              setDim(d);
              setOp(c?.op ?? "is");
              setText(c?.op === "contains" ? (c.keys[0] ?? "") : "");
              search.current?.focus();
            }}
          >
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div class="fm-right">
        {/* biome-ignore lint/a11y/useSemanticElements: a styled segment, not a fieldset */}
        <div class="fm-ops" role="group" aria-label="Condition">
          {OPS.map((id) => (
            <button
              type="button"
              aria-pressed={op === id}
              onClick={() => {
                setOp(id);
                search.current?.focus();
              }}
            >
              {opText(id)}
            </button>
          ))}
        </div>
        <label class="fm-search">
          <svg class="fm-i" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            ref={search}
            type="text"
            aria-label="Search values"
            autocomplete="off"
            spellcheck={false}
            placeholder={op === "contains" ? `Type a part of the ${noun}` : `Search ${values.length} values`}
            value={text}
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
            onKeyDown={onEnter}
          />
        </label>
        {op === "contains" && !realContains && (
          <p class="fm-hint">Only the values of the loaded report are searched.</p>
        )}
        <div class="fm-list">
          {op === "contains" && shown && (
            <button
              type="button"
              class="fm-use"
              disabled={!canContains}
              onClick={() => apply(realContains ? [shown] : used, realContains ? "contains" : "is")}
            >
              <span>{`${curLabel} contains “${shown}”`}</span>
              <em>
                {count === 0
                  ? `No loaded ${noun} matches “${shown}”.`
                  : count === 1
                    ? `1 ${noun} matches`
                    : `${int(count)} ${noun}s match`}
              </em>
              {canContains && <kbd>↵</kbd>}
            </button>
          )}
          {op === "contains" && !realContains && shown && matched.keys.length > MAX_FILTER_KEYS && (
            <p class="fm-empty">{`The first ${MAX_FILTER_KEYS} are used.`}</p>
          )}
          <div class="fm-cap">
            <span>{`${curLabel} ${opText(op)}`}</span>
            <span>{curDim === "entryPage" ? "Entries" : "Visitors"}</span>
          </div>
          {(picking ? rows : matched.values).map((v) => {
            const on = pressed(v);
            return (
              <div class="fm-row" key={v.id}>
                {picking && (
                  <button
                    type="button"
                    class="fm-tick"
                    aria-pressed={on}
                    aria-label={`${on ? "Remove" : "Add"} ${v.label}`}
                    onClick={() => toggle(v)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m3.5 8.5 3 3 6-7" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  class="fm-val"
                  aria-current={on ? "true" : undefined}
                  onClick={() => (picking ? apply(v.keys) : setText(v.label))}
                >
                  <span class={mono ? "fm-mono" : undefined}>{v.label}</span>
                  <em>{Number.isNaN(v.visitors) ? "–" : int(v.visitors)}</em>
                </button>
              </div>
            );
          })}
          {picking && rows.length === 0 && (
            <p class="fm-empty">{shown ? `No ${noun} matches “${shown}”.` : `No ${noun} values are loaded.`}</p>
          )}
          {own && (
            <button type="button" class="fm-remove" onClick={() => apply([])}>
              {`Remove the ${noun} filter`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
