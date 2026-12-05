// Scrub and key logic of the traffic chart. No DOM globals: elements are passed in.
import { indexFromX, stepIndex } from "@cloud-engine-analytics/shared/scrub.js";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.js";
import { renderDaySentence, renderSentence } from "./render.js";

/**
 * chart: element with addEventListener and classList; bars: elements with classList;
 * sentence: element whose markup setHtml replaces; rect(): {left, width} of the bar area.
 */
export function mountScrub({ chart, bars, sentence, rect, values, from, total }) {
  const n = bars.length;
  let at = null;
  function scrub(i) {
    const next = Number.isInteger(i) && i >= 0 && i < n ? i : null;
    if (next === at) return;
    at = next;
    chart.classList.toggle("land-traffic-chart--scrub", at != null);
    bars.forEach((b, j) => {
      b.classList.toggle("land-traffic-bar--on", j === at);
    });
    setHtml(sentence, at == null ? renderSentence(total) : renderDaySentence(values[at], from + at));
  }
  chart.addEventListener("pointermove", (e) => {
    const r = rect();
    scrub(indexFromX(e.clientX, r.left, r.width, 0, n));
  });
  chart.addEventListener("pointerleave", () => scrub(null));
  chart.addEventListener("blur", () => scrub(null));
  chart.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") scrub(stepIndex(at, -1, n));
    else if (e.key === "ArrowRight") scrub(stepIndex(at, 1, n));
    else if (e.key === "Escape") scrub(null);
    else return;
    e.preventDefault();
  });
  return { scrub, index: () => at };
}
