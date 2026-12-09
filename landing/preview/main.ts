import { createClient } from "@cloud-engine-analytics/shared/api.ts";
import { todayDay } from "@cloud-engine-analytics/shared/range.ts";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { rangeForKey } from "./keys.ts";
import { loadPreview } from "./load.ts";
import { panelDays, panelTotal, renderPanel, renderPanelDaySentence, renderPanelSentence } from "./render.ts";
import type { PanelMetric, PanelRange, PanelStats } from "./render.ts";
import { mountScrub } from "./scrub.ts";

const el = document.getElementById("preview");
if (el) {
  let ready: { stats: PanelStats; you: boolean } | null = null;
  const state: { range: PanelRange; metric: PanelMetric } = { range: "7d", metric: "visitors" };

  const mountChart = (stats: PanelStats) => {
    const barsEl = el.querySelector(".land-panel-bars");
    const chart = el.querySelector<HTMLElement>(".land-panel-chart");
    const sentence = el.querySelector(".land-panel-sentence");
    if (!barsEl || !chart || !sentence) return;
    const { range, metric } = state;
    const days = panelDays(stats, range);
    mountScrub({
      chart,
      bars: [...barsEl.children],
      sentence,
      rect: () => barsEl.getBoundingClientRect(),
      rangeSentence: () => renderPanelSentence(panelTotal(stats, range), metric, range),
      daySentence: (i) => renderPanelDaySentence(days[i], metric),
    });
  };

  const update = (next: Partial<typeof state>, focus?: string) => {
    if (!ready) return;
    const changed = (next.range ?? state.range) !== state.range || (next.metric ?? state.metric) !== state.metric;
    if (!changed) return;
    Object.assign(state, next);
    setHtml(el, renderPanel(ready.stats, { ...state, you: ready.you }));
    if (focus) el.querySelector<HTMLElement>(focus)?.focus();
    mountChart(ready.stats);
  };

  el.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const range = target?.closest<HTMLElement>("[data-range]");
    const metric = target?.closest<HTMLElement>("[data-metric]");
    if (range && el.contains(range)) {
      const value = range.dataset.range as PanelRange;
      update({ range: value }, `[data-range="${value}"]`);
    } else if (metric && el.contains(metric)) {
      const value = metric.dataset.metric as PanelMetric;
      update({ metric: value }, `[data-metric="${value}"]`);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!ready) return;
    const range = rangeForKey(e);
    if (range) update({ range });
  });

  loadPreview(el, {
    createClient,
    todayDay,
    webdriver: navigator.webdriver,
    readIgnore: () => localStorage.getItem("cea_ignore"),
    hostname: location.hostname,
    onReady(stats) {
      ready = { stats, you: !!el.querySelector(".land-panel-you") };
      mountChart(stats);
    },
  });
}
