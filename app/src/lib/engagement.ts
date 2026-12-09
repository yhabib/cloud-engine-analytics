import type { EngagementRow, PageRow } from "../../../shared/api-types.ts";
import { formatMetric } from "../../../shared/metrics.ts";

export function averageSeconds({ seconds, count }: EngagementRow): number | null {
  return Number.isFinite(count) && count > 0 ? Math.round(seconds / count) : null;
}

export function averageDepth({ depth, count }: EngagementRow): number | null {
  return count === 0 ? null : Math.min(100, Math.round(depth / count));
}

export function durationText(seconds: number | null): string {
  return seconds === null ? "" : formatMetric(seconds, "visit-duration");
}

export function hasEngagement(rows: readonly EngagementRow[]): boolean {
  return rows.some(({ count }) => count > 0);
}

export function engagementRows(pages: readonly Pick<PageRow, "key" | "views">[], engagement: readonly EngagementRow[]) {
  const views = new Map(pages.map((page) => [page.key, page.views]));
  return engagement
    .map((row) => ({ key: row.key, seconds: averageSeconds(row), depth: averageDepth(row) }))
    .sort(
      (a, b) => (views.get(b.key) ?? -1) - (views.get(a.key) ?? -1) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
}
