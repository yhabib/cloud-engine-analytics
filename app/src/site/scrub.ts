import { createContext } from "preact";
import type { Bucket } from "../lib/shared.ts";

// What the chart tells the sentence (the bar under the pointer) and the page tells the chart (a key step).
export type ChartLink = {
  bucket: Bucket | null;
  setBucket(bucket: Bucket | null): void;
  // Where the chart puts what lies below the sky of the page: the axis and the zone switch.
  lower: HTMLElement | null;
  // Filled by the chart: read the next or the previous bar, go back to the total, or read the scrubbed day.
  // The comparison switch of the control bar: show the period before as a second line.
  showPrevious: boolean;
  setShowPrevious(on: boolean): void;
  controls: { current: { step(delta: number): void; reset(): void; day(): number | null } | null };
};

export const ChartContext = createContext<ChartLink>({
  bucket: null,
  setBucket() {},
  lower: null,
  showPrevious: false,
  setShowPrevious() {},
  controls: { current: null },
});
