import { type CanisterResources, formatBytes, formatCycles } from "../lib/canister-status.ts";

export function CanisterStatus({ resources }: { resources: CanisterResources }) {
  const { cycles, memoryBytes, stableMemoryBytes } = resources;
  return (
    <section class="canister-status" data-canister-status aria-label="Canister">
      <h2 class="canister-status__title">Canister</h2>
      <dl class="canister-status__list">
        <div class="canister-status__item">
          <dt class="canister-status__label">Cycles</dt>
          <dd class="canister-status__value">{formatCycles(cycles)}</dd>
        </div>
        <div class="canister-status__item">
          <dt class="canister-status__label">Memory</dt>
          <dd class="canister-status__value">{formatBytes(memoryBytes)}</dd>
        </div>
        <div class="canister-status__item">
          <dt class="canister-status__label">Stable memory</dt>
          <dd class="canister-status__value">{formatBytes(stableMemoryBytes)}</dd>
        </div>
      </dl>
    </section>
  );
}
