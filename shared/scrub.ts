/** Bar index under a pointer x, or null outside the bar area. */
export function indexFromX(x: number, left: number, width: number, pad: number, n: number): number | null {
  const area = width - pad;
  if (!(n > 0) || !(area > 0)) return null;
  const i = Math.floor(((x - left - pad) / area) * n);
  return i >= 0 && i < n ? i : null;
}

/** The bar after a step. From null, -1 goes to the last bar and +1 to the first. */
export function stepIndex(current: number | null, delta: number, n: number): number | null {
  if (!(n > 0)) return null;
  if (current == null) return delta < 0 ? n - 1 : 0;
  return Math.min(n - 1, Math.max(0, current + delta));
}
