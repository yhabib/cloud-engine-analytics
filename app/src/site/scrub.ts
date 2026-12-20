import { createContext } from "preact";
import type { Bucket } from "../lib/shared.ts";

// What the chart tells the page (the bar under the pointer) and the page tells the chart (a key step).
export type ChartLink = {
  bucket: Bucket | null;
  setBucket(bucket: Bucket | null): void;
  // Filled by the chart: read the next or the previous bar, go back to the total, or read the scrubbed day.
  controls: { current: { step(delta: number): void; reset(): void; day(): number | null } | null };
};

export const ChartContext = createContext<ChartLink>({
  bucket: null,
  setBucket() {},
  controls: { current: null },
});
