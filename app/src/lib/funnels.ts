import type { FunnelStep } from "@cloud-engine-analytics/shared/api-types.ts";

export const FUNNEL_PARAM = "funnel";

function isFunnelName(name: string | null): name is string {
  if (name === null || name.length === 0) return false;
  let length = 0;
  for (const character of name) {
    const code = character.charCodeAt(0);
    length += 1;
    if (length > 64 || code <= 0x1f || code === 0x7f) return false;
  }
  return true;
}

export function readFunnelParam(search: string): string | null {
  const name = new URLSearchParams(search).get(FUNNEL_PARAM);
  return isFunnelName(name) ? name : null;
}

export function withFunnel(path: string, name: string | null): string {
  if (!isFunnelName(name)) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${new URLSearchParams({ [FUNNEL_PARAM]: name })}`;
}

export function stepLabel(step: FunnelStep): string {
  return "event" in step ? `Event: ${step.event}` : `Page: ${step.path}`;
}

export type FunnelRow = {
  label: string;
  visitors: number;
  ofFirst: number | null;
  dropOff: number | null;
};

function roundedPercent(count: number, total: number): number {
  const percent = (count / total) * 100;
  return Math.round(percent * 10) / 10;
}

export function funnelRows(steps: FunnelStep[], visitors: number[]): FunnelRow[] {
  const first = Number(visitors[0]) || 0;
  return steps.map((step, i) => {
    const count = Number(visitors[i]) || 0;
    const previous = Number(visitors[i - 1]) || 0;
    return {
      label: stepLabel(step),
      visitors: count,
      ofFirst: first === 0 ? null : roundedPercent(count, first),
      dropOff: i === 0 || previous === 0 ? null : roundedPercent(previous - count, previous),
    };
  });
}

export function conversionRate(visitors: number[]): number | null {
  const first = visitors[0];
  if (visitors.length < 2 || first === 0) return null;
  return roundedPercent(visitors[visitors.length - 1], first);
}

export function percentText(p: number | null): string {
  return p === null ? "n/a" : `${p.toFixed(1)}%`;
}
