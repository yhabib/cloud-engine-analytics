// Conversion rate math for the site page's Goals panel. Pure module, no DOM.
import type { Conversions } from "./shared.ts";

export type GoalRow = {
  name: string;
  visitors: number;
  conversions: number;
  rate: number | null;
  currency: string | null;
  // Thousandths of a unit of `currency`.
  revenue: number | null;
  revenueCount: number | null;
  average: number | null;
};

function amountOrNull(x: number | null | undefined): number | null {
  return x === null || x === undefined ? null : Number(x) || 0;
}

export function moneyText(thousandths: number, currency: string): string {
  const amount = thousandths / 1000;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    const digits = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3, useGrouping: false }).format(amount);
    return `${digits} ${currency}`;
  }
}

export function revenueText(row: GoalRow): string {
  if (row.currency === null || row.revenue === null) return "";
  const total = `${moneyText(row.revenue, row.currency)} revenue`;
  return row.average === null ? total : `${total} · ${moneyText(row.average, row.currency)} average`;
}

// The revenue column of a goal: the total as text and the full wording as label.
export function revenueCell(row: GoalRow): { text: string; label: string } {
  if (row.currency === null || row.revenue === null) return { text: "–", label: "No revenue" };
  return { text: moneyText(row.revenue, row.currency), label: revenueText(row) };
}

export function goalRows(c: Conversions): GoalRow[] {
  const total = Number(c.visitors) || 0;
  return c.goals.map((g) => {
    const visitors = Number(g.visitors) || 0;
    const conversions = Number(g.conversions) || 0;
    const rate = visitors > 0 && total > 0 ? Math.round((visitors / total) * 1000) / 10 : null;
    const currency = g.currency ?? null;
    const revenue = amountOrNull(g.revenue);
    const revenueCount = amountOrNull(g.revenueCount);
    const average = revenue !== null && revenueCount ? Math.round(revenue / revenueCount) : null;
    return { name: g.name, visitors, conversions, rate, currency, revenue, revenueCount, average };
  });
}

export function rateText(rate: number | null): string {
  return rate === null ? "" : `${rate.toFixed(1)}%`;
}
