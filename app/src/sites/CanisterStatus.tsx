import { type CanisterResources, type EngineMeter, engineMeters } from "../lib/canister-status.ts";

const FRAME: EngineMeter[] = ["Cycles", "Memory", "Stable memory"].map((label) => ({
  label,
  value: "–",
  share: 0,
  note: "\u00a0",
  warn: false,
}));

// Without resources: the same panel with no values, for the time before the answer.
export function CanisterStatus({ resources }: { resources: CanisterResources | null }) {
  if (!resources)
    return (
      <section class="panel engine is-frame" aria-hidden="true">
        <Meters meters={FRAME} />
      </section>
    );
  return (
    <section class="panel engine" data-canister-status aria-label="Engine">
      <Meters meters={engineMeters(resources)} />
    </section>
  );
}

function Meters({ meters }: { meters: EngineMeter[] }) {
  return (
    <>
      <div class="panel-head">
        <h2 class="panel-title">Engine</h2>
      </div>
      <div class="panel-body engine__meters">
        {meters.map((m) => (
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
    </>
  );
}
