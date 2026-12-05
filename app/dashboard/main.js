// @ts-check
import { createClient, createAuth } from "@cloud-engine-analytics/shared/api.js";
import {
  todayDay,
  buckets,
  noteBuckets,
  NOTE_RANGE,
  hourBuckets,
  minuteBuckets,
  seriesKind,
  RANGES,
  CUSTOM_RANGE,
  MAX_CUSTOM_DAYS,
  isoOfDay,
  dayOfIso,
} from "@cloud-engine-analytics/shared/range.js";
import { createController } from "./controller.js";
import { createNoteStore } from "./notes.js";
import { renderNotePanel, dateToDay, defaultNoteDay } from "./note-panel.js";
import { resolveCanisterId, readCanisterEnv } from "../lib/canister-id.js";
import { METRICS, metricValue, formatMetric } from "@cloud-engine-analytics/shared/metrics.js";
import { sayHtml, pageTitle } from "./say.js";
import { changeHtml } from "./changes.js";
import { SORTS, DEFAULT_SORT } from "./overview.js";
import { openMenu, closeMenu, isMenuOpen } from "./picker.js";
import { openCustomPicker, closeCustomPicker, isCustomPickerOpen } from "./custom-picker.js";
import { zoneNote } from "./zone.js";
import { shortcutOf, mountHelp } from "./keys.js";
import { mountNav } from "./nav.js";
import { mountMetricRow } from "./metric-row.js";
import { mountChart } from "./plot.js";
import { findSpikes, SPIKE_METRICS } from "./spikes.js";
import { spikeNoteHtml } from "./spike-note.js";
import { mountLive } from "./live.js";
import { reportStatus } from "./status.js";
import { isStale, STALE_CLASS, STALE_IDS } from "./stale.js";
import { initMap } from "./map.js";
import { html, raw, replaceHtml, setHtml } from "@cloud-engine-analytics/shared/ui/html.js";
import { init as initTabs } from "@cloud-engine-analytics/shared/ui/tabs.ts";
import { carryCanister } from "@cloud-engine-analytics/shared/ui/shell.ts";
import { settingsPath, noteHref } from "@cloud-engine-analytics/shared/routes.js";

/** @typedef {import("./controller.js").State} State */
/** @typedef {import("@cloud-engine-analytics/shared/range.js").Bucket} Bucket */
/** @typedef {import("./picker.js").MenuItem} MenuItem */
/** @typedef {import("./types.js").Stats} Stats */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id)); // the elements come from index.html
const say = $("say");
const change = $("change");
const plot = $("plot");
const axis = $("axis");
const zoneBox = $("zone");
const zoneSwitchLabel = $("zone-switch-label");
const zoneSwitch = /** @type {HTMLInputElement} */ ($("zone-switch"));
const zoneNoteEl = $("zone-note");
const caption = $("chart-caption");
const report = $("report");
const authButton = /** @type {HTMLButtonElement} */ ($("auth-button"));
const message = $("message");
const statusLine = $("report-status");
let signedIn = false;
/** @type {State | null} */
let current = null; // the last drawn state
let stale = false;
/** @type {Bucket[]} */
let series = [];
let sortId = DEFAULT_SORT; // the sort chosen on the sites page

carryCanister(document, window.location.search);

const built =
  /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="analytics-canister-id"]'))?.content ?? "";
const canisterId = resolveCanisterId({ search: window.location.search, built, env: readCanisterEnv() });

const canister = new URLSearchParams(window.location.search).get("canister")?.trim();
if (canister) /** @type {HTMLAnchorElement} */ ($("settings-link")).href = settingsPath(canister);

// Notes live in this browser only; storage is null when access throws.
function openStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const notesEl = $("notes");
let noteDay = /** @type {number | undefined} */ (undefined); // the date typed in the form
let noteText = "";
let noteBusy = false;

function renderNotes() {
  const state = current;
  if (!state || !state.owner || !state.site) {
    notesEl.hidden = true;
    setHtml(notesEl, html``);
    return;
  }
  const day = noteDay ?? defaultNoteDay(state, todayDay());
  setHtml(
    notesEl,
    renderNotePanel(
      /** @type {any} */ ({ notes: state.notes, day, text: noteText, error: state.noteError, busy: noteBusy }),
    ),
  );
  notesEl.hidden = false;
}

const CHEVRON = raw(
  '<svg class="say-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
);

// The sentence while there is no report: only the site, so it can still be changed.
/** @param {string | null} site */
function siteOnlyHtml(site) {
  if (!site) return html`Dashboard`;
  return html`<button type="button" class="say-tok" data-pick="site" aria-haspopup="menu" aria-expanded="false">${site}${CHEVRON}</button>`;
}

// The series kind of a state: custom ranges depend on their days.
/** @param {State} state */
function kindOf(state) {
  return seriesKind(state.range, {
    from: /** @type {number} */ (state.from),
    to: /** @type {number} */ (state.to),
    today: todayDay(),
  });
}

// The days of the note view, for the range chip of the sentence.
/** @param {State} state */
function daysOf(state) {
  return state.range === NOTE_RANGE && state.from != null && state.to != null
    ? { from: state.from, to: state.to }
    : undefined;
}

/**
 * @param {State} state
 * @param {string | null} kind
 */
function totalHtml(state, kind) {
  return sayHtml({
    site: state.site,
    metric: state.metric,
    value: metricValue(/** @type {Stats} */ (state.stats).total, state.metric),
    rangeId: state.range,
    bucket: null,
    kind,
    from: state.from,
    to: state.to,
    days: daysOf(state),
    zone: state.zone,
  });
}

// Realtime draws page views per minute, whatever metric is chosen.
/**
 * @param {State} state
 * @param {string | null} kind
 */
function chartMetric(state, kind) {
  return kind === "minute" ? "views" : state.metric;
}

/**
 * @param {State} state
 * @param {string | null} kind
 * @returns {Bucket[]}
 */
function seriesOf(state, kind) {
  const stats = /** @type {Stats} */ (state.stats); // only the day branch reads it, and it has stats
  if (kind === "hour") return hourBuckets(state.hours ?? [], /** @type {number} */ (state.from), Date.now());
  if (kind === "minute") return minuteBuckets(state.realtime?.minutes ?? []);
  if (state.range === NOTE_RANGE) return noteBuckets(stats.days, /** @type {number} */ (state.day), todayDay());
  return buckets(stats.days, state.range, stats.from, stats.to);
}

const spikeEl = $("spike");
let spikes = new Map(); // day -> { value, median } of the last drawn chart

// The flags for the chart: only on day ranges, with a baseline and a spike metric.
/**
 * @param {State} state
 * @param {string | null} kind
 * @param {string} metric
 */
function spikeFlags(state, kind, metric) {
  spikes = new Map();
  if (kind !== "day" || !Array.isArray(state.baseline) || !SPIKE_METRICS.includes(metric)) return undefined;
  spikes = findSpikes(
    state.baseline,
    series.map((b) => b.start),
    metric,
  );
  return spikes.size ? series.map((b) => spikes.has(b.start)) : undefined;
}

/**
 * @param {State} state
 * @param {string | null} kind
 * @returns {import("./plot.js").ChartOptions}
 */
function chartOptions(state, kind) {
  const metric = chartMetric(state, kind);
  const flags = spikeFlags(state, kind, metric);
  /** @type {import("./plot.js").ChartOptions} */
  const options = { metric, rangeId: state.range, kind: /** @type {string} */ (kind), zone: state.zone };
  if (flags) options.spikes = flags;
  options.notes = state.notes;
  options.noteHref = (day) => noteHref(/** @type {string} */ (state.site), day, { canister });
  return options;
}

/**
 * @param {number | null} i
 * @param {string} metric
 */
function showSpike(i, metric) {
  const bucket = i == null ? null : series[i];
  const info = bucket && !bucket.future ? spikes.get(bucket.start) : undefined;
  if (!info || !current?.stats) {
    setHtml(spikeEl, html``);
    return;
  }
  const day = /** @type {number} */ (/** @type {Bucket} */ (bucket).start); // info is set, so bucket is a day bar
  /** @param {{ source: string | null, page: string | null } | null | undefined} top */
  const note = (top) => spikeNoteHtml({ day, value: info.value, median: info.median, metric, top });
  setHtml(spikeEl, note(undefined));
  const site = current.site;
  controller.dayTop(day).then((top) => {
    const b = scrubAt == null ? null : series[scrubAt];
    if (current?.site === site && b && b.start === day && spikes.has(day)) setHtml(spikeEl, note(top));
  });
}

/** @type {number | null} */
let scrubAt = null; // the bar under the pointer or keyboard, or null
/** @param {number | null} i */
function onScrub(i) {
  if (stale) return;
  scrubAt = i;
  if (!current || !current.stats || isMenuOpen() || isCustomPickerOpen()) return;
  const bucket = i == null ? null : series[i];
  if (i != null && !bucket) return;
  const shown = bucket && !bucket.future ? bucket : null;
  const kind = kindOf(current);
  const metric = chartMetric(current, kind);
  // A minute bar leaves the metric row on the totals.
  row.scrub(shown && shown.minute == null ? i : null);
  showSpike(shown ? i : null, metric);
  const sentence = shown
    ? sayHtml({
        site: current.site,
        metric,
        value: metricValue(shown, metric),
        rangeId: current.range,
        bucket: shown,
        kind,
        from: current.from,
        to: current.to,
        days: daysOf(current),
        zone: current.zone,
      })
    : totalHtml(current, kind);
  setHtml(say, sentence);
}

const metrics = $("metrics");
const row = mountMetricRow(metrics, { onPick: (id) => controller.selectMetric(id) });
const chart = mountChart(plot, axis, { onScrub });
const help = mountHelp($("help-button"), $("help-panel"));
if ($("nav-toggle") && $("dash-nav")) mountNav($("nav-toggle"), $("dash-nav"));

const live = mountLive($("live"), { onOpen: () => controller.selectRange("realtime") });
// "sites" is left out: the controller hands out a new array on every render.
/** @type {(keyof State)[]} */
const STABLE = [
  "site",
  "range",
  "metric",
  "stats",
  "previous",
  "html",
  "signedIn",
  "busy",
  "message",
  "zone",
  "from",
  "to",
  "notes",
  "owner",
  "day",
  "noteError",
];
/**
 * @param {string[] | undefined} a
 * @param {string[] | undefined} b
 */
const sameSites = (a, b) =>
  a === b ||
  (Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((s, i) => s === b[i] || JSON.stringify(s) === JSON.stringify(b[i])));

/** @param {State} state */
function updateStatus(state) {
  /** @type {{ kind: string, site?: string | null, rangeId?: string, count?: number, query?: string }} */
  let info = { kind: "other" };
  if (state.stats) info = { kind: "report", site: state.site, rangeId: state.range };
  else if (report.querySelector('[aria-busy="true"]') && !report.querySelector("[data-site-card]"))
    info = { kind: "loading" };
  else if (report.querySelector("[data-site-grid]")) {
    info = {
      kind: "sites",
      count: report.querySelectorAll("[data-site-card]").length,
      query: /** @type {HTMLInputElement | null} */ (report.querySelector("[data-site-search]"))?.value ?? "",
    };
  }
  const text = reportStatus(info);
  if (statusLine.textContent !== text) statusLine.textContent = text;
}

/** @param {State} state */
function render(state) {
  document.title = pageTitle({ site: state.site, rangeId: state.range });
  stale = isStale(current, state);
  if (stale) {
    live.update(state.site ? state.live : null);
    for (const id of STALE_IDS) $(id).classList.add(STALE_CLASS);
    report.setAttribute("aria-busy", "true");
    const text = reportStatus({ kind: "loading" });
    if (statusLine.textContent !== text) statusLine.textContent = text;
    return;
  }
  for (const id of STALE_IDS) $(id).classList.remove(STALE_CLASS);
  report.removeAttribute("aria-busy");
  const prev = current;
  const liveOnly =
    !!prev && state.stats && STABLE.every((k) => prev[k] === state[k]) && sameSites(prev.sites, state.sites);
  current = state;
  const { stats } = state;
  const kind = stats ? kindOf(state) : null;
  live.update(state.site ? state.live : null);
  if (liveOnly) {
    // A 30 s refresh: only the chart and the live element change.
    series = seriesOf(state, kind);
    const keep = scrubAt;
    chart.update(series, chartOptions(state, kind));
    if (keep != null) chart.scrub(keep); // update() clears a scrub; put it back
    return;
  }
  closeMenu();
  closeCustomPicker();
  const focused = /** @type {HTMLElement | null} */ (document.activeElement)?.dataset?.pick;
  if (stats) {
    setHtml(say, totalHtml(state, kind));
    const changeMarkup = changeHtml({ stats, previous: state.previous, metric: state.metric, rangeId: state.range });
    setHtml(change, changeMarkup);
    change.hidden = String(changeMarkup) === "";
    series = seriesOf(state, kind);
    row.update({ total: stats.total, series: kind === "minute" ? [] : series, metric: state.metric });
    metrics.hidden = false;
    plot.hidden = false;
    axis.hidden = false;
    caption.hidden = kind !== "minute";
    zoneBox.hidden = kind === "minute";
    zoneSwitchLabel.hidden = kind !== "hour";
    zoneSwitch.checked = state.zone === "utc";
    zoneNoteEl.textContent = zoneNote({ kind, zone: state.zone }) ?? "";
    chart.update(series, chartOptions(state, kind));
  } else {
    spikes = new Map();
    setHtml(spikeEl, html``);
    setHtml(say, siteOnlyHtml(state.site));
    setHtml(change, html``);
    change.hidden = true;
    series = [];
    metrics.hidden = true;
    plot.hidden = true;
    axis.hidden = true;
    caption.hidden = true;
    zoneBox.hidden = true;
  }
  if (focused) /** @type {HTMLElement | null} */ (say.querySelector(`[data-pick="${focused}"]`))?.focus();
  if (!prev || prev.html !== state.html || !prev.stats !== !stats) {
    setHtml(report, state.html);
    if (stats) {
      initTabs(report);
      initMap(report);
    }
  } else if (state.grid && prev.grid !== state.grid) {
    const grid = report.querySelector("[data-site-grid]");
    if (grid) replaceHtml(grid, state.grid);
  }
  renderNotes();
  updateStatus(state);
  signedIn = state.signedIn;
  authButton.textContent = signedIn ? "Sign out" : "Sign in";
  authButton.disabled = state.busy;
  message.textContent = state.message;
}

const controller = createController({
  createClient,
  createAuth,
  search: () => window.location.search,
  pathname: () => window.location.pathname,
  canisterId,
  setUrl: (url) => history.replaceState(null, "", url + window.location.hash),
  navigate: (url) => window.location.assign(url),
  todayDay,
  isVisible: () => document.visibilityState === "visible",
  render,
  trackerUrl: window.location.origin + "/tracker.js",
  notes: /** @type {any} */ (createNoteStore(openStorage())),
  location: { protocol: window.location.protocol, host: window.location.host },
});

/**
 * @param {string} kind
 * @returns {{ items: MenuItem[], pick: (v: string) => void }}
 */
function menuItems(kind) {
  const state = /** @type {State} */ (current); // open() checks current first
  if (kind === "site") {
    return {
      items: state.sites.map((s) => ({ value: s, label: s, checked: s === state.site })),
      pick: (v) => controller.selectSite(v),
    };
  }
  if (kind === "metric") {
    return {
      items: METRICS.map((m) => ({
        value: m.id,
        label: m.unit[0].toUpperCase() + m.unit.slice(1),
        note: formatMetric(metricValue(/** @type {Stats} */ (state.stats).total, m.id), m.id),
        checked: m.id === state.metric,
      })),
      pick: (v) => controller.selectMetric(v),
    };
  }
  return {
    items: [...RANGES, CUSTOM_RANGE].map((r) => ({
      value: r.id,
      label: r.label,
      key: r.key,
      // MenuItem types group as string, but the ranges number their groups and the picker only compares them
      group: /** @type {string} */ (/** @type {unknown} */ (r.group)),
      checked: r.id === state.range,
    })),
    pick: (v) => {
      if (v === CUSTOM_RANGE.id) {
        // Let the menu click finish bubbling before the picker listens for outside clicks.
        setTimeout(openCustom, 0);
      } else {
        controller.selectRange(v);
      }
    },
  };
}

function openCustom() {
  const button = say.querySelector('[data-pick="range"]');
  if (!button || !current?.stats || current.from == null || current.to == null) return false;
  const today = todayDay();
  openCustomPicker(
    button,
    {
      from: isoOfDay(current.from),
      to: isoOfDay(current.to),
      min: isoOfDay(today - (MAX_CUSTOM_DAYS - 1)),
      max: isoOfDay(today),
    },
    /**
     * @param {string} from
     * @param {string} to
     */
    (from, to) => controller.selectCustomRange(dayOfIso(from), dayOfIso(to)),
  );
  return true;
}

/** @param {string} kind */
function open(kind) {
  const button = say.querySelector(`[data-pick="${kind}"]`);
  if (!button || !current) return false;
  if (kind !== "site" && !current.stats) return false;
  const { items, pick } = menuItems(kind);
  openMenu(button, items, pick);
  return true;
}

say.addEventListener("click", (e) => {
  const b = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest("[data-pick]"));
  if (b) open(/** @type {string} */ (b.dataset.pick));
});

document.addEventListener("keydown", (e) => {
  if (isMenuOpen() || isCustomPickerOpen()) return;
  const action = shortcutOf(e);
  if (!action) return;
  if (action === "site" || action === "metric") {
    if (open(action)) e.preventDefault();
  } else if (action === "custom") {
    if (!stale && openCustom()) e.preventDefault();
  } else if (RANGES.some((r) => r.id === action)) {
    controller.selectRange(action);
  } else if (action === "prev") {
    if (stale) return;
    if (current?.stats) chart.step(-1);
  } else if (action === "next") {
    if (stale) return;
    if (current?.stats) chart.step(1);
  } else if (action === "escape") {
    help.toggle(false);
    chart.scrub(null);
  } else if (action === "help") {
    help.toggle();
  } else if (action === "search") {
    const input = /** @type {HTMLInputElement | null} */ (report.querySelector("[data-site-search]"));
    if (input) {
      e.preventDefault();
      input.focus();
    }
  }
});

zoneSwitch.addEventListener("change", () => controller.selectZone(zoneSwitch.checked ? "utc" : "local"));

authButton.addEventListener("click", () => (signedIn ? controller.signOut() : controller.signIn()));
report.addEventListener("click", (e) => {
  if (/** @type {Element} */ (e.target).closest('[data-action="retry"]')) controller.retry();
  if (/** @type {Element} */ (e.target).closest('[data-action="sign-in"]')) controller.signIn();
});

report.addEventListener("input", (e) => {
  const input = /** @type {HTMLInputElement | null} */ (
    /** @type {Element} */ (e.target).closest("[data-site-search]")
  );
  if (input) controller.setQuery(input.value);
});
report.addEventListener("click", (e) => {
  const button = /** @type {Element} */ (e.target).closest("[data-site-sort]");
  if (!button || !current) return;
  openMenu(
    button,
    SORTS.map((s) => ({ value: s.id, label: s.label, checked: s.id === sortId })),
    (id) => {
      controller.setSort(id);
      sortId = id;
      const label = SORTS.find((s) => s.id === id)?.label;
      const span = button.querySelector("span");
      if (label && span) span.textContent = label;
    },
  );
});

report.addEventListener("submit", (e) => {
  const form = /** @type {HTMLFormElement | null} */ (
    /** @type {Element} */ (e.target).closest('form[data-form="create-site"]')
  );
  if (!form) return;
  e.preventDefault();
  controller.createSite(
    /** @type {{ id: HTMLInputElement, origins: HTMLInputElement }} */ (/** @type {unknown} */ (form.elements)).id
      .value,
    /** @type {{ id: HTMLInputElement, origins: HTMLInputElement }} */ (/** @type {unknown} */ (form.elements)).origins
      .value,
  );
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") controller.refreshLive();
});

controller.start();

notesEl.addEventListener("input", (e) => {
  const t = /** @type {HTMLInputElement} */ (e.target);
  if (t.name === "text") noteText = t.value;
  else if (t.name === "date") noteDay = dateToDay(t.value) ?? undefined;
});

notesEl.addEventListener("submit", async (e) => {
  const form = /** @type {HTMLFormElement | null} */ (
    /** @type {Element} */ (e.target).closest('form[data-form="note"]')
  );
  if (!form) return;
  e.preventDefault();
  if (noteBusy) return;
  const date = /** @type {HTMLInputElement} */ (form.elements.namedItem("date")).value;
  const text = /** @type {HTMLInputElement} */ (form.elements.namedItem("text")).value;
  const day = dateToDay(date);
  noteText = text;
  noteDay = day ?? undefined;
  if (day == null) {
    if (current) current = { ...current, noteError: "The date is not valid." };
    renderNotes();
    return;
  }
  noteBusy = true;
  renderNotes();
  const result = await controller.saveNote(day, text);
  noteBusy = false;
  if (!result?.error) noteText = "";
  renderNotes();
});

notesEl.addEventListener("click", async (e) => {
  const target = /** @type {Element} */ (e.target);
  const edit = /** @type {HTMLElement | null} */ (target.closest("[data-note-edit]"));
  const del = /** @type {HTMLElement | null} */ (target.closest("[data-note-delete]"));
  if (edit && current) {
    const day = Number(edit.dataset.noteEdit);
    const note = current.notes.find((n) => n.day === day);
    if (!note) return;
    noteDay = day;
    noteText = note.text;
    renderNotes();
    /** @type {HTMLInputElement | null} */ (notesEl.querySelector('input[name="text"]'))?.focus();
  } else if (del) {
    await controller.saveNote(Number(del.dataset.noteDelete), "");
  }
});
