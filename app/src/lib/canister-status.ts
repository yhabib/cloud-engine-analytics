// Formatting of the canister cycle balance and memory. Pure: no DOM.

export type CanisterResources = {
  cycles: number;
  stableMemoryBytes: number;
  memoryBytes: number;
};

const T = 1e12;
const B = 1e9;

export function formatCycles(n: number): string {
  const v = Number(n);
  if (v > 0 && v < 0.01 * T) return `${(v / B).toFixed(2)} B cycles`;
  return `${((Number.isFinite(v) ? v : 0) / T).toFixed(2)} T cycles`;
}

// A cloud engine holds 0 cycles by design: show that as included, not as an empty balance.
export function cyclesValue(n: number): string {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? formatCycles(v) : "Included in your engine";
}

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"] as const;

export function formatBytes(n: number): string {
  let v = Number(n);
  if (!Number.isFinite(v) || v < 0) v = 0;
  let i = 0;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return i === 0 ? `${v} B` : `${v.toFixed(1)} ${UNITS[i]}`;
}
