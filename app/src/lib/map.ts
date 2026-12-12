// Pure logic of the world map: the viewBox, the fill scale and the readout text.

export const MAP_VIEWBOX = "0 0 1000 386.8";

// Fill share (percent of the high colour) of a country with `value` visitors: a square-root scale, 0 for none.
export function fillShare(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || value <= 0 || max <= 0) return 0;
  return Math.round(100 * Math.sqrt(Math.min(value, max) / max));
}

export function readoutText(name: string | null, visitors: unknown): string {
  const n = Number(visitors) || 0;
  return `${name}: ${n.toLocaleString("en-US")} ${n === 1 ? "visitor" : "visitors"}`;
}
