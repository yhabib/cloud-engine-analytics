import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { nextTabIndex } from "../lib/ledger.ts";

export type TabSpec = {
  id: string;
  title: string;
  body: ComponentChildren;
  class?: string;
  action?: ComponentChildren;
};

function TabAction({ action }: { action: ComponentChildren }) {
  return <>{action}</>;
}

// A ledger section with a heading and an accessible tab list: roving tabindex, arrow keys, Home and End. Panels stay mounted, hidden.
export function Tabs(props: { title: string; name: string; tabs: TabSpec[]; after?: ComponentChildren }) {
  const [selected, setSelected] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const prefix = "ledger";
  const count = props.tabs.length;
  const active = props.tabs[selected];
  const choose = (index: number, focus: boolean) => {
    setSelected(index);
    if (focus) refs.current[index]?.focus();
  };
  return (
    <section class={`ledger-section ledger-section--${props.name}`}>
      <div class="ledger-head">
        <h2 class="ledger-title">{props.title}</h2>
        <div class="ledger-tabs" role="tablist" aria-label={props.title}>
          {props.tabs.map((tab, i) => (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              class="ledger-tab"
              role="tab"
              id={`${prefix}-tab-${tab.id}`}
              aria-selected={i === selected}
              aria-controls={`${prefix}-panel-${tab.id}`}
              tabIndex={i === selected ? 0 : -1}
              onClick={() => choose(i, false)}
              onKeyDown={(event) => {
                const next = nextTabIndex(i, event.key, count);
                if (next === null) return;
                event.preventDefault();
                choose(next, true);
              }}
            >
              {tab.title}
            </button>
          ))}
        </div>
        {active?.action && <TabAction key={active.id} action={active.action} />}
      </div>
      {props.tabs.map((tab, i) => (
        <TabPanel key={tab.id} tab={tab} prefix={prefix} shown={i === selected} />
      ))}
      {props.after}
    </section>
  );
}

function TabPanel(props: { tab: TabSpec; prefix: string; shown: boolean }) {
  const { tab, prefix, shown } = props;
  return (
    <div
      role="tabpanel"
      id={`${prefix}-panel-${tab.id}`}
      class={tab.class}
      aria-labelledby={`${prefix}-tab-${tab.id}`}
      hidden={!shown}
    >
      {tab.body}
    </div>
  );
}
