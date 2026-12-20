import { type CanisterResources, engineMeters } from "../lib/canister-status.ts";

export function CanisterStatus({ resources }: { resources: CanisterResources }) {
  return (
    <section class="panel engine" data-canister-status aria-label="Engine">
      <div class="panel-head">
        <h2 class="panel-title">Engine</h2>
      </div>
      <div class="panel-body engine__meters">
        {engineMeters(resources).map((m) => (
          <div class="engine__meter" data-engine-meter key={m.label}>
            <div class="engine__top">
              <span>{m.label}</span>
              <b>{m.value}</b>
            </div>
            <div class="engine__track">
              <i
                class={m.warn ? "engine__fill engine__fill--warn" : "engine__fill"}
                style={{ width: `${Math.min(100, Math.max(0, m.share * 100))}%` }}
              />
            </div>
            <p class="engine__note">{m.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
