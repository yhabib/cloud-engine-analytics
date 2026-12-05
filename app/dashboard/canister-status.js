// HTML of the "Canister" block on the sites page: cycle balance and memory.
// Pure functions that return Html for the markup; no DOM.
import { html } from "@cloud-engine-analytics/shared/ui/html.js";

const T = 1e12;
const B = 1e9;

export function formatCycles(n) {
  const v = Number(n);
  if (v > 0 && v < 0.01 * T) return `${(v / B).toFixed(2)} B cycles`;
  return `${((Number.isFinite(v) ? v : 0) / T).toFixed(2)} T cycles`;
}

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

export function formatBytes(n) {
  let v = Number(n);
  if (!Number.isFinite(v) || v < 0) v = 0;
  let i = 0;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return i === 0 ? `${v} B` : `${v.toFixed(1)} ${UNITS[i]}`;
}

const item = (label, value) =>
  html`<div class="canister-status__item"><dt class="canister-status__label">${label}</dt><dd class="canister-status__value">${value}</dd></div>`;

export function renderCanisterStatus({ cycles, stableMemoryBytes, memoryBytes }) {
  return html`<section class="canister-status" data-canister-status aria-label="Canister"><h2 class="canister-status__title">Canister</h2><dl class="canister-status__list">${item("Cycles", formatCycles(cycles))}${item("Memory", formatBytes(memoryBytes))}${item("Stable memory", formatBytes(stableMemoryBytes))}</dl></section>`;
}
