import { todayDay } from "@cloud-engine-analytics/shared/range.ts";
import { html, setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { loadPreview } from "./load.ts";
import { createClient } from "./query.ts";
import { panelDayText, panelSeries, renderPanel, renderPanelHover } from "./render.ts";
import type { PanelMetric, PanelRange, PanelStats } from "./render.ts";
import { mountScrub } from "./scrub.ts";

const el = document.getElementById("preview");
if (el) {
  let ready: { stats: PanelStats; you: boolean } | null = null;
  const state: { range: PanelRange; metric: PanelMetric } = { range: "30d", metric: "visitors" };

  const mountChart = (stats: PanelStats) => {
    const chart = el.querySelector<HTMLElement>(".land-panel-chart");
    const plot = el.querySelector(".land-panel-plot");
    const hover = el.querySelector(".land-panel-hover");
    const say = el.querySelector(".land-panel-say");
    if (!chart || !plot || !hover || !say) return;
    const { metric } = state;
    const { days, values } = panelSeries(stats, state.range, metric);
    mountScrub({
      chart,
      count: days.length,
      rect: () => plot.getBoundingClientRect(),
      show(i, byKey) {
        chart.classList.toggle("land-panel-chart--scrub", i !== null);
        setHtml(hover, i === null ? html`` : renderPanelHover(days, values, metric, i));
        // Only a key speaks the day: a pointer that moves would speak without end.
        say.textContent = i !== null && byKey ? panelDayText(days[i], values[i], metric) : "";
      },
    });
  };

  const update = (next: Partial<typeof state>, focus: string) => {
    if (!ready) return;
    const changed = (next.range ?? state.range) !== state.range || (next.metric ?? state.metric) !== state.metric;
    if (!changed) return;
    Object.assign(state, next);
    setHtml(el, renderPanel(ready.stats, { ...state, you: ready.you }));
    el.querySelector<HTMLElement>(focus)?.focus();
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

  loadPreview(el, {
    createClient,
    todayDay,
    webdriver: navigator.webdriver,
    readIgnore: () => localStorage.getItem("cea_ignore"),
    hostname: location.hostname,
    onReady(stats, you) {
      ready = { stats, you };
      mountChart(stats);
    },
  });
}
