// Formatting of the canister cycle balance and memory. Pure: no DOM.

import { memoryShare, memoryWarning } from "./memory.ts";

export type CanisterResources = {
  cycles: number;
  stableMemoryBytes: number;
  memoryBytes: number;
  memoryLimitBytes?: number | null;
  lowMemory?: boolean | null;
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

// The backend reports no burn rate, so the cycles meter compares the balance with one typical top-up.
export const CYCLES_REFERENCE = 10 * T;

// The stable memory limit of one canister on the Internet Computer.
export const STABLE_MEMORY_LIMIT_BYTES = 500 * 1024 ** 3;
const STABLE_MEMORY_LIMIT_LABEL = "500 GiB";

export type EngineMeter = {
  label: string;
  value: string;
  share: number;
  note: string;
  warn: boolean;
};

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** "Under 1%" below one percent, else the rounded percent. */
function percent(share: number): string {
  return share < 0.01 ? "Under 1%" : `${Math.round(clamp(share) * 100)}%`;
}

/** The three meters of the Engine block: the share is 0..1, the fill width. */
export function engineMeters(r: CanisterResources): EngineMeter[] {
  const cycles = Number(r.cycles);
  const hasCycles = Number.isFinite(cycles) && cycles > 0;
  const cycleShare = hasCycles ? clamp(cycles / CYCLES_REFERENCE) : 1;
  const mem = memoryShare({
    memoryBytes: r.memoryBytes,
    memoryLimitBytes: r.memoryLimitBytes ?? null,
    lowMemory: r.lowMemory ?? null,
  });
  const stable = clamp(r.stableMemoryBytes / STABLE_MEMORY_LIMIT_BYTES);
  return [
    {
      label: "Cycles",
      value: cyclesValue(r.cycles),
      share: cycleShare,
      note: hasCycles
        ? `${percent(cycles / CYCLES_REFERENCE)} of a ${CYCLES_REFERENCE / T} T top-up.`
        : "Nothing to top up.",
      warn: false,
    },
    {
      label: "Memory",
      value: formatBytes(r.memoryBytes),
      share: mem === null ? 0 : clamp(mem),
      note: mem === null ? "No memory limit set." : `${percent(mem)} of ${formatBytes(r.memoryLimitBytes ?? 0)}.`,
      warn: memoryWarning({
        memoryBytes: r.memoryBytes,
        memoryLimitBytes: r.memoryLimitBytes ?? null,
        lowMemory: r.lowMemory ?? null,
      }),
    },
    {
      label: "Stable memory",
      value: formatBytes(r.stableMemoryBytes),
      share: stable,
      note: `${percent(r.stableMemoryBytes / STABLE_MEMORY_LIMIT_BYTES)} of ${STABLE_MEMORY_LIMIT_LABEL}.`,
      warn: false,
    },
  ];
}
