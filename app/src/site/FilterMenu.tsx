import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { placeMenu } from "../components/Menu.tsx";
import { countryPlaces } from "../lib/countries.ts";
import { type FilterValue, keyText, matchKeys, MAX_FILTER_KEYS, valuesOf } from "../lib/filters.ts";
import type { Filter, FilterDimension } from "../lib/shared.ts";
import type { SiteActions, SiteState } from "./types.ts";

type Entry = { dimension: FilterDimension; label: string; noun: string };

const entry = (dimension: FilterDimension, label: string, noun = label.toLowerCase()): Entry => ({
  dimension,
  label,
  noun,
});

const plural = (noun: string, n: number) => (n === 1 ? noun : `${noun}s`);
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

  const country: FilterDimension = stats && countryPlaces(stats).source === "ip" ? "country" : "timeZone";
  const entries = useMemo(() => {
    const list = [
      entry("path", "Page"),
      entry("referrer", "Source"),
      entry("utmSource", "Campaign source"),
      entry("utmMedium", "Campaign medium"),
      entry("utmCampaign", "Campaign name"),
      entry("ref", "Ref"),
      entry(country, "Country"),
      entry("language", "Language"),
      entry("browser", "Browser"),
      entry("os", "System"),
      entry("device", "Screen"),
    ];
    if (state.goals.data) list.push(entry("goal", "Goal"));
    list.push(entry("event", "Event"));
    for (const p of state.eventProps.data?.props ?? []) list.push(entry(`prop:${p.name}`, p.name, p.name));
    return list;
  }, [country, state.goals.data, state.eventProps.data]);

  const first = props.dimension === "timeZone" || props.dimension === "country" ? country : (props.dimension ?? "path");
  const [dim, setDim] = useState<FilterDimension>(first);
  const [op, setOp] = useState<"is" | "contains">("is");
  const [text, setText] = useState("");
  const current = entries.find((e) => e.dimension === dim) ?? (entries[0] as Entry);
  const own = filters.find((f) => f.dimension === current.dimension);
  const ownKeys = own?.keys ?? [];
  const mono = dim === "path" || dim === "event";

  let values = seen.current.get(current.dimension);
  if (!values) {
    values = valuesOf({ stats, goals: state.goals.data, props: state.eventProps.data }, current.dimension);
    if (values.length > 0) seen.current.set(current.dimension, values);
  }
  const matched = matchKeys(values, text);
  // The keys of the filter that the loaded report does not list, so that they can be removed.
  const missing: FilterValue[] = ownKeys
    .filter((k) => !values.some((v) => v.keys.includes(k)))
    .map((k) => ({ id: k, label: keyText(current.dimension, k), keys: [k], visitors: Number.NaN }));
  const rows = op === "is" ? [...matchKeys(missing, text).values, ...matched.values] : [];
  const used = matched.keys.slice(0, MAX_FILTER_KEYS);

  const close = () => {
    const el = root.current;
    if (el?.matches(":popover-open")) el.hidePopover();
  };
  const change = (keys: string[]) => {
    const { dimension } = current;
    setLocal([...filters.filter((f) => f.dimension !== dimension), ...(keys.length ? [{ dimension, keys }] : [])]);
    if (keys.length > 0) actions.setFilter({ dimension, keys });
    else actions.removeFilter(dimension);
  };
  const apply = (keys: string[]) => {
    change(keys);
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

  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (op === "contains") {
      if (used.length > 0) apply(used);
    } else if (rows[0]) apply(rows[0].keys);
  };

  const noun = current.noun;
  const shown = text.trim();
  const count = matched.values.length;

  return (
    <div ref={root} class="pick-menu filter-menu" popover="auto" role="dialog" aria-label="Filter">
      <div class="fm-dims" role="tablist" aria-label="Filter by">
        {entries.map((e) => {
          const has = filters.some((f) => f.dimension === e.dimension);
          return (
            <button
              type="button"
              role="tab"
              class={has ? "has" : undefined}
              aria-selected={e.dimension === current.dimension}
              onClick={() => {
                setDim(e.dimension);
                setText("");
                search.current?.focus();
              }}
            >
              <span>{e.label}</span>
            </button>
          );
        })}
      </div>
      <div class="fm-right">
        {/* biome-ignore lint/a11y/useSemanticElements: a styled segment, not a fieldset */}
        <div class="fm-ops" role="group" aria-label="Condition">
          {(["is", "contains"] as const).map((o) => (
            <button
              type="button"
              aria-pressed={op === o}
              onClick={() => {
                setOp(o);
                search.current?.focus();
              }}
            >
              {o}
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
        {op === "contains" && <p class="fm-hint">Only the values of the loaded report are searched.</p>}
        <div class="fm-list">
          {op === "contains" && shown && (
            <button type="button" class="fm-use" disabled={count === 0} onClick={() => apply(used)}>
              <span>{`${current.label} contains “${shown}”`}</span>
              <em>
                {count === 0
                  ? `No loaded ${noun} matches “${shown}”.`
                  : `${int(count)} ${plural(noun, count)} ${count === 1 ? "matches" : "match"}`}
              </em>
              {count > 0 && <kbd>↵</kbd>}
            </button>
          )}
          {op === "contains" && shown && matched.keys.length > MAX_FILTER_KEYS && (
            <p class="fm-empty">{`The first ${MAX_FILTER_KEYS} are used.`}</p>
          )}
          <div class="fm-cap">
            <span>{`${current.label} ${op}`}</span>
            <span>Visitors</span>
          </div>
          {(op === "is" ? rows : matched.values).map((v) => {
            const on = pressed(v);
            return (
              <div class="fm-row" key={v.id}>
                {op === "is" && (
                  <button
                    type="button"
                    class="fm-tick"
                    aria-pressed={on}
                    aria-label={`${on ? "Remove" : "Add"} ${v.label}`}
                    onClick={() => toggle(v)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m3.500 8.500 3 3 6-7" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  class="fm-val"
                  aria-current={on ? "true" : undefined}
                  onClick={() => (op === "is" ? apply(v.keys) : setText(v.label))}
                >
                  <span class={mono ? "fm-mono" : undefined}>{v.label}</span>
                  <em>{Number.isNaN(v.visitors) ? "–" : int(v.visitors)}</em>
                </button>
              </div>
            );
          })}
          {op === "is" && rows.length === 0 && (
            <p class="fm-empty">{shown ? `No ${noun} matches “${shown}”.` : `No ${noun} values are loaded.`}</p>
          )}
          {own && (
            <button
              type="button"
              class="fm-remove"
              onClick={() => {
                apply([]);
              }}
            >
              {`Remove the ${noun} filter`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
