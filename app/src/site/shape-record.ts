import { readShape, type shapeState, writeShape } from "../lib/shape.ts";
import type { PanelShape } from "./BarList.tsx";

// Reads the shape of each panel of the report from the page, and keeps it for the next load of this address.
// `state`: the sign-in state when the report was complete.
export function recordShape(ledger: Element | null | undefined, state: ReturnType<typeof shapeState>): void {
  const panels = { ...(readShape(false) as Record<string, PanelShape> | null) };
  const sections = [...(ledger?.querySelectorAll<HTMLElement>(".panel.ledger-section") ?? [])];
  const bodies = sections.map((el) => el.querySelector<HTMLElement>(".panel-body"));
  // The natural heights, without the room that useKeptRoom keeps. All at once: a panel takes the height of the
  // panel beside it.
  // The page is shorter for a moment: the scroll position comes back after the measure.
  const top = scrollY;
  const kept = bodies.map((body) => body?.style.minHeight ?? "");
  for (const body of bodies) if (body) body.style.minHeight = "";
  sections.forEach((el, i) => {
    const name = /ledger-section--(\S+)/.exec(el.className)?.[1];
    const body = bodies[i];
    const tabs = [...el.querySelectorAll(".panel-head .ledger-tab")];
    const sel = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
    );
    // A reload shows the first tab again, and Conversions the tab that it picks from the data: a tab that the
    // visitor chose is not kept.
    if (!name || !body || el.dataset.picked || (sel > 0 && name !== "conversions")) return;
    const h = Number.parseFloat(getComputedStyle(body).height) || 0;
    const n = [...body.querySelectorAll<HTMLElement>(".ledger-row")].filter((row) => row.offsetParent).length;
    panels[name] = { h, n, tabs: tabs.map((tab) => tab.textContent ?? ""), sel };
  });
  bodies.forEach((body, i) => {
    if (body) body.style.minHeight = kept[i];
  });
  if (scrollY !== top) scrollTo(scrollX, top);
  writeShape(panels, state);
}
