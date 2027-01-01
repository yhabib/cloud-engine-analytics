import { type ComponentChildren, Fragment } from "preact";
import { useRef, useState } from "preact/hooks";
import { nextTabIndex } from "../lib/ledger.ts";
import { Menu } from "./Menu.tsx";

export type TabSpec = {
  id: string;
  title: string;
  // The text of the tab, when the title is too long for a row of tabs. The title stays the name of the tab.
  short?: string;
  body: ComponentChildren;
  class?: string;
  action?: ComponentChildren;
};

// 3 tabs or more become one menu button on a narrow screen. 3 tabs do it only on the smallest phone.
export const tabSize = (count: number, wide?: boolean) =>
  count < 3 ? "" : count === 3 ? "few" : wide ? "wide" : "many";

// A panel with a heading and an accessible tab list: roving tabindex, arrow keys, Home and End. Panels stay mounted, hidden.
// `plain` gives a section with no frame, for a list inside another section.
export function Tabs(props: {
  title: string;
  name: string;
  tabs: TabSpec[];
  after?: ComponentChildren;
  plain?: boolean;
  // The shown tab, when the parent decides it. `onSelect` then gets each choice of the user.
  selected?: string;
  onSelect?: (id: string) => void;
  // A panel of the full width: its tabs stay in a row down to a phone.
  wide?: boolean;
  // The panel shows a choice of the user (a tab, an opened row), not what a new load shows.
  picked?: boolean;
}) {
  const [own, setOwn] = useState(props.tabs[0]?.id);
  const selected = props.selected ?? own;
  const setSelected = (id: string | undefined) => {
    if (id === undefined) return;
    setOwn(id);
    props.onSelect?.(id);
  };
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const prefix = "ledger";
  const count = props.tabs.length;
  const active = props.tabs.find((tab) => tab.id === selected) ?? props.tabs[0];
  if (props.selected === undefined && active?.id !== own) setOwn(active?.id);
  const choose = (index: number, focus: boolean) => {
    setSelected(props.tabs[index].id);
    if (focus) refs.current[index]?.focus();
  };
  const size = props.plain ? "" : tabSize(count, props.wide);
  const framed = (cls: string, panel: string) => (props.plain ? cls : `${panel} ${cls}`);
  const body = (
    <>
      {props.tabs.map((tab) => (
        <TabPanel key={tab.id} tab={tab} prefix={prefix} shown={tab.id === active?.id} />
      ))}
      {active?.action && <Fragment key={active.id}>{active.action}</Fragment>}
      {props.after}
    </>
  );
  return (
    <section
      class={framed(`ledger-section ledger-section--${props.name}`, "panel")}
      data-picked={props.picked || undefined}
    >
      <div class={framed("ledger-head", "panel-head")}>
        <h2 class={framed("ledger-title", "panel-title")}>{props.title}</h2>
        <div class={`ledger-tabs ledger-tabs--${size}`} role="tablist" aria-label={props.title}>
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
              aria-label={tab.short ? tab.title : undefined}
              aria-selected={tab.id === active?.id}
              aria-controls={`${prefix}-panel-${tab.id}`}
              tabIndex={tab.id === active?.id ? 0 : -1}
              onClick={() => choose(i, false)}
              onKeyDown={(event) => {
                const next = nextTabIndex(i, event.key, count);
                if (next === null) return;
                event.preventDefault();
                choose(next, true);
              }}
            >
              {tab.short ?? tab.title}
            </button>
          ))}
        </div>
        {size && (
          // The same choice as one button, for a narrow screen.
          <span class={`ledger-tabpick ledger-tabpick--${size}`}>
            <Menu
              triggerClass="ledger-tabbtn"
              label={props.title}
              items={props.tabs.map((tab) => ({ value: tab.id, label: tab.title, checked: tab.id === active?.id }))}
              onPick={setSelected}
            >
              {active?.title}
            </Menu>
          </span>
        )}
      </div>
      {props.plain ? body : <div class="panel-body">{body}</div>}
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
