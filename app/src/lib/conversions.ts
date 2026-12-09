// Conversion rate math for the site page's Goals panel. Pure module, no DOM.
import type { Conversions } from "./shared.ts";

export type GoalRow = {
  name: string;
  visitors: number;
  conversions: number;
  rate: number | null;
};

export function goalRows(c: Conversions): GoalRow[] {
  const total = Number(c.visitors) || 0;
  return c.goals.map((g) => {
    const visitors = Number(g.visitors) || 0;
    const conversions = Number(g.conversions) || 0;
    const rate = visitors > 0 && total > 0 ? Math.round((visitors / total) * 1000) / 10 : null;
    return { name: g.name, visitors, conversions, rate };
  });
}

export function rateText(rate: number | null): string {
  return rate === null ? "" : `${rate.toFixed(1)}%`;
}
