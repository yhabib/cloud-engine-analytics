import { createClient, createAuth } from "./api.js";
import { todayDay, buckets, priorSeries, RANGES, DEFAULT_RANGE } from "./range.js";
import { createController } from "./controller.js";
import { escape } from "./chart.js";
import { METRICS, metricValue, formatMetric } from "./metrics.js";
import { sayHtml, subHtml } from "./say.js";
import { openMenu, closeMenu, isMenuOpen } from "./picker.js";
import { shortcutOf, mountHelp } from "./keys.js";
import { createLive, liveView } from "./live.js";
import { mountChart } from "./plot.js";
import { init as initTabs } from "../ui/tabs.js";
import { carryCanister } from "../ui/shell.js";

const $ = (id) => document.getElementById(id);
const say = $("say");
const sub = $("sub");
const plot = $("plot");
const legend = $("legend");
const legendPrior = $("legend-prior");
const live = $("live");
const liveCount = $("live-count");
const legendBefore = $("legend-before");
const axis = $("axis");
const report = $("report");
const authButton = $("auth-button");
const message = $("message");
let signedIn = false;
let current = null; // the last state given to render
let series = [];
let hasReport = false;
let hasPrior = false;

function updateLegend() {
  legendPrior.hidden = !hasPrior;
  legend.hidden = !hasReport || (!hasPrior && live.hidden);
}

const poller = createLive({
  read: (site) => controller.live(site),
  onChange(count) {
    const view = liveView(count);
    live.hidden = view.hidden;
    liveCount.textContent = view.text;
    live.toggleAttribute("data-pulse", view.pulse);
    updateLegend();
  },
});

carryCanister(document, window.location.search);

const canister = new URLSearchParams(window.location.search).get("canister")?.trim();
if (canister) $("settings-link").href = `/settings.html?canister=${encodeURIComponent(canister)}`;

const CHEVRON =
  '<svg class="say-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The sentence while there is no report: only the site, so it can still be changed.
function siteOnlyHtml(site) {
  if (!site) return "Dashboard";
  return `<button type="button" class="say-tok" data-pick="site" aria-haspopup="menu" aria-expanded="false">${escape(site)}${CHEVRON}</button>`;
}

function totalHtml(state) {
  return sayHtml({
    site: state.site,
    metric: state.metric,
    value: metricValue(state.stats.total, state.metric),
    rangeId: state.range,
    bucket: null,
  });
}

function onScrub(i) {
  if (!current || !current.stats || isMenuOpen()) return;
  const bucket = i == null ? null : series[i];
  if (i != null && !bucket) return;
  say.innerHTML = bucket
    ? sayHtml({
        site: current.site,
        metric: current.metric,
        value: metricValue(bucket, current.metric),
        rangeId: current.range,
        bucket,
      })
    : totalHtml(current);
}

const chart = mountChart(plot, axis, { onScrub });
const help = mountHelp($("help-button"), $("help-panel"));

function render(state) {
  closeMenu();
  const focused = document.activeElement?.dataset?.pick;
  current = state;
  const { stats } = state;
  hasReport = !!stats;
  if (stats) {
    say.innerHTML = totalHtml(state);
    series = buckets(stats.days, state.range, stats.from, stats.to);
    const aligned = priorSeries(series, state.prior, state.range);
    sub.innerHTML = subHtml(stats.total, state.metric, {
      prior: state.prior ? state.prior.total : null,
      rangeId: state.range,
    });
    plot.hidden = false;
    axis.hidden = false;
    chart.update(series, { metric: state.metric, rangeId: state.range, prior: aligned });
    if (aligned) {
      const r = RANGES.find((x) => x.id === state.range) || RANGES.find((x) => x.id === DEFAULT_RANGE);
      legendBefore.textContent = r.before[0].toUpperCase() + r.before.slice(1);
    }
    hasPrior = !!aligned;
  } else {
    say.innerHTML = siteOnlyHtml(state.site);
    sub.innerHTML = "";
    series = [];
    hasPrior = false;
    plot.hidden = true;
    axis.hidden = true;
  }
  if (focused) say.querySelector(`[data-pick="${focused}"]`)?.focus();
  updateLegend();
  poller.watch(stats ? state.site : null);
  report.innerHTML = state.html;
  if (stats) initTabs(report);
  signedIn = state.signedIn;
  authButton.textContent = signedIn ? "Sign out" : "Sign in";
  authButton.disabled = state.busy;
  message.textContent = state.message;
}

const controller = createController({
  createClient,
  createAuth,
  search: () => window.location.search,
  setSearch: (search) =>
    history.replaceState(null, "", window.location.pathname + search + window.location.hash),
  todayDay,
  render,
  trackerUrl: window.location.origin + "/tracker.js",
});

function menuItems(kind) {
  const state = current;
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
        note: formatMetric(metricValue(state.stats.total, m.id), m.id),
        checked: m.id === state.metric,
      })),
      pick: (v) => controller.selectMetric(v),
    };
  }
  return {
    items: RANGES.map((r) => ({
      value: r.id,
      label: r.phrase[0].toUpperCase() + r.phrase.slice(1),
      key: r.key,
      checked: r.id === state.range,
    })),
    pick: (v) => controller.selectRange(v),
  };
}

function open(kind) {
  const button = say.querySelector(`[data-pick="${kind}"]`);
  if (!button || !current) return false;
  if (kind !== "site" && !current.stats) return false;
  const { items, pick } = menuItems(kind);
  openMenu(button, items, pick);
  return true;
}

say.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick]");
  if (b) open(b.dataset.pick);
});
sub.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-metric]");
  if (b) controller.selectMetric(b.dataset.metric);
});

document.addEventListener("keydown", (e) => {
  if (isMenuOpen()) return;
  const action = shortcutOf(e);
  if (!action) return;
  if (action === "site" || action === "metric") {
    if (open(action)) e.preventDefault();
  } else if (action === "7d" || action === "30d" || action === "12m") {
    controller.selectRange(action);
  } else if (action === "prev") {
    if (current?.stats) chart.step(-1);
  } else if (action === "next") {
    if (current?.stats) chart.step(1);
  } else if (action === "escape") {
    help.toggle(false);
    chart.scrub(null);
  } else if (action === "help") {
    help.toggle();
  }
});

authButton.addEventListener("click", () => (signedIn ? controller.signOut() : controller.signIn()));
report.addEventListener("click", (e) => {
  if (e.target.closest('[data-action="retry"]')) controller.retry();
  if (e.target.closest('[data-action="sign-in"]')) controller.signIn();
});

report.addEventListener("submit", (e) => {
  const form = e.target.closest('form[data-form="create-site"]');
  if (!form) return;
  e.preventDefault();
  controller.createSite(form.elements.id.value, form.elements.origins.value);
});

controller.start();
