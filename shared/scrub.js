// @ts-check
/**
 * Bar index under a pointer x, or null outside the bar area.
 * @param {number} x
 * @param {number} left
 * @param {number} width
 * @param {number} pad
 * @param {number} n
 */
export function indexFromX(x, left, width, pad, n) {
  const area = width - pad;
  if (!(n > 0) || !(area > 0)) return null;
  const i = Math.floor(((x - left - pad) / area) * n);
  return i >= 0 && i < n ? i : null;
}

/**
 * The bar after a step. From null, -1 goes to the last bar and +1 to the first.
 * @param {number | null} current
 * @param {number} delta
 * @param {number} n
 */
export function stepIndex(current, delta, n) {
  if (!(n > 0)) return null;
  if (current == null) return delta < 0 ? n - 1 : 0;
  return Math.min(n - 1, Math.max(0, current + delta));
}
