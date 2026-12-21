// Scrub and key logic of the panel chart. No DOM globals: elements are passed in.
import { indexFromX, stepIndex } from "@cloud-engine-analytics/shared/scrub.ts";

export interface ScrubOptions {
  chart: {
    addEventListener(type: "pointermove" | "pointerdown", listener: (e: { clientX: number }) => void): void;
    addEventListener(type: "keydown", listener: (e: { key: string; preventDefault(): void }) => void): void;
    addEventListener(type: "pointerleave" | "blur", listener: () => void): void;
  };
  /** The number of days in the chart. */
  count: number;
  /** {left, width} of the plot area. */
  rect(): { left: number; width: number };
  /** Shows the day at index i, or the whole range for null. byKey: an arrow key picked the day. */
  show(i: number | null, byKey: boolean): void;
}

export function mountScrub({ chart, count: n, rect, show }: ScrubOptions) {
  let at: number | null = null;
  function scrub(i: number | null, byKey = false) {
    const next = i != null && Number.isInteger(i) && i >= 0 && i < n ? i : null;
    if (next === at) return;
    at = next;
    show(at, byKey);
  }
  const point = (e: { clientX: number }) => {
    const r = rect();
    scrub(indexFromX(e.clientX, r.left, r.width, 0, n));
  };
  chart.addEventListener("pointermove", point);
  chart.addEventListener("pointerdown", point);
  chart.addEventListener("pointerleave", () => scrub(null));
  chart.addEventListener("blur", () => scrub(null));
  chart.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") scrub(stepIndex(at, -1, n), true);
    else if (e.key === "ArrowRight") scrub(stepIndex(at, 1, n), true);
    else if (e.key === "Escape") scrub(null);
    else return;
    e.preventDefault();
  });
  return { scrub, index: () => at };
}
