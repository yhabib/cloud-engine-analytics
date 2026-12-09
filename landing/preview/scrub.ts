// Scrub and key logic of the panel chart. No DOM globals: elements are passed in.
import { indexFromX, stepIndex } from "@cloud-engine-analytics/shared/scrub.ts";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import type { Html } from "@cloud-engine-analytics/shared/ui/html.ts";

/** A class list that can toggle a class. */
export interface Toggler {
  classList: { toggle(name: string, force?: boolean): unknown };
}

export interface ScrubOptions {
  chart: Toggler & {
    addEventListener(type: "pointermove", listener: (e: { clientX: number }) => void): void;
    addEventListener(type: "keydown", listener: (e: { key: string; preventDefault(): void }) => void): void;
    addEventListener(type: "pointerleave" | "blur", listener: () => void): void;
  };
  bars: Toggler[];
  sentence: { innerHTML: string };
  rect(): { left: number; width: number };
  /** The sentence of the whole range. */
  rangeSentence(): Html;
  /** The sentence of the day at index i. */
  daySentence(i: number): Html;
}

/**
 * chart: element with addEventListener and classList; bars: elements with classList;
 * sentence: element whose markup setHtml replaces; rect(): {left, width} of the bar area.
 */
export function mountScrub({ chart, bars, sentence, rect, rangeSentence, daySentence }: ScrubOptions) {
  const n = bars.length;
  let at: number | null = null;
  function scrub(i: number | null) {
    const next = i != null && Number.isInteger(i) && i >= 0 && i < n ? i : null;
    if (next === at) return;
    at = next;
    chart.classList.toggle("land-panel-chart--scrub", at != null);
    bars.forEach((b, j) => {
      b.classList.toggle("land-panel-bar--on", j === at);
    });
    setHtml(sentence, at == null ? rangeSentence() : daySentence(at));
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
