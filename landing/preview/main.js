import { createClient } from "../../app/lib/api.js";
import { todayDay } from "@cloud-engine-analytics/shared/range.js";
import { loadPreview } from "./load.js";
import { dailyVisitors } from "./render.js";
import { mountScrub } from "./scrub.js";

const el = document.getElementById("preview");
if (el) {
  loadPreview(el, {
    createClient,
    todayDay,
    onReady(stats) {
      const barsEl = el.querySelector(".land-traffic-bars");
      mountScrub({
        chart: el.querySelector(".land-traffic-chart"),
        bars: [...barsEl.children],
        sentence: el.querySelector(".land-traffic-sentence"),
        rect: () => barsEl.getBoundingClientRect(),
        values: dailyVisitors(stats),
        from: stats.from,
        total: stats.total.visitors,
      });
    },
  });
}
