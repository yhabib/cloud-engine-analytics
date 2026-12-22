import { readShape, type shapeState, writeShape } from "../lib/shape.ts";
import type { PanelShape } from "./BarList.tsx";

// Reads the shape of each panel of the report from the page, and keeps it for the next load of this address.
// `state`: the sign-in state when the report was complete.
export function recordShape(ledger: Element | null | undefined, state: ReturnType<typeof shapeState>): void {
  const panels: Record<string, unknown> = { ...(readShape(false) as Record<string, PanelShape> | null) };
  const sections = [...(ledger?.querySelectorAll<HTMLElement>(".panel.ledger-section") ?? [])];
  const bodies = sections.map((el) => el.querySelector<HTMLElement>(".panel-body"));
  // The natural heights, without the room that useKeptRoom keeps. All at once: a panel takes the height of the
  // panel beside it.
  // The page is shorter for a moment: the scroll position comes back after the measure.
  const top = scrollY;
  const kept = bodies.map((body) => body?.style.minHeight ?? "");
  for (const body of bodies) if (body) body.style.minHeight = "";
  const read = sections.map((el, i) => {
    const name = /ledger-section--(\S+)/.exec(el.className)?.[1];
    const body = bodies[i];
    const tabs = [...el.querySelectorAll(".panel-head .ledger-tab")];
    const sel = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
    );
    // A reload shows the first tab again, and Conversions the tab that it picks from the data: a tab that the
    // visitor chose is not kept.
    const chosen = !!el.dataset.picked || (sel > 0 && name !== "conversions");
    if (!name || !body) return { chosen };
    const h = Number.parseFloat(getComputedStyle(body).height) || 0;
    const n = [...body.querySelectorAll<HTMLElement>(".ledger-row")].filter((row) => row.offsetParent).length;
    return {
      chosen,
      name,
      grid: !!el.closest(".ledger-grid"),
      shape: { h, n, tabs: tabs.map((tab) => tab.textContent ?? ""), sel },
    };
  });
  // A chosen tab in the grid can stretch the panel beside it: then no panel of the grid is kept.
  const stretched = read.some((panel) => panel.chosen && panel.grid !== false);
  for (const panel of read)
    if (panel.name && !panel.chosen && !(panel.grid && stretched)) panels[panel.name] = panel.shape;
  bodies.forEach((body, i) => {
    if (body) body.style.minHeight = kept[i];
  });
  if (scrollY !== top) scrollTo(scrollX, top);
  // The strip: its height, or 0 for a report with no data in the period before. A view with no strip keeps no value.
  const strip = ledger?.querySelector<HTMLElement>(".movers");
  if ((ledger as HTMLElement | null)?.dataset.movers === "none") panels.movers = 0;
  else if (strip) panels.movers = strip.getBoundingClientRect().height;
  else delete panels.movers;
  // The tiles have no use for the change line.
  if (document.querySelector("#metrics[data-plain]")) panels.bare = true;
  else delete panels.bare;
  writeShape(panels, state);
}
