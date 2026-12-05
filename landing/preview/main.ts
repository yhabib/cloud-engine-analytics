import { createClient } from "@cloud-engine-analytics/shared/api.js";
import { todayDay } from "@cloud-engine-analytics/shared/range.js";
import { loadPreview } from "./load.ts";
import type { Stats } from "./render.ts";
import { dailyVisitors } from "./render.ts";
import { mountScrub } from "./scrub.ts";

const el = document.getElementById("preview");
if (el) {
  loadPreview(el, {
    createClient,
    todayDay,
    onReady(stats: Stats) {
      const barsEl = el.querySelector(".land-traffic-bars");
      const chart = el.querySelector<HTMLElement>(".land-traffic-chart");
      const sentence = el.querySelector(".land-traffic-sentence");
      if (!barsEl || !chart || !sentence) return;
      mountScrub({
        chart,
        bars: [...barsEl.children],
        sentence,
        rect: () => barsEl.getBoundingClientRect(),
        values: dailyVisitors(stats),
        from: stats.from ?? 0,
        total: stats.total?.visitors ?? 0,
      });
    },
  });
}
