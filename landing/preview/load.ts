// Fills the panel element. No DOM globals: the element and dependencies are passed in.
// The mount stays hidden and empty unless the stats load and have visitors.
import { parseParams } from "@cloud-engine-analytics/shared/range.ts";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { panelDays, renderPanel, showYouLabel } from "./render.ts";
import type { PanelStats } from "./render.ts";

/** The members of the preview element that loadPreview uses. */
export interface PreviewElement {
  dataset?: { canister?: string; site?: string };
  innerHTML: string;
  removeAttribute(name: string): void;
}

export interface PreviewDeps {
  createClient(options: { canisterId: string }): { stats(site: string, from: number, to: number): Promise<PanelStats> };
  todayDay(): number;
  onReady?(stats: PanelStats): void;
  /** navigator.webdriver */
  webdriver?: boolean;
  /** localStorage.getItem("cea_ignore"); may throw. */
  readIgnore?(): string | null;
  /** location.hostname */
  hostname?: string;
}

export async function loadPreview(
  el: PreviewElement,
  { createClient, todayDay, onReady, webdriver, readIgnore, hostname }: PreviewDeps,
): Promise<void> {
  const canisterId = parseParams(`?canister=${encodeURIComponent(el.dataset?.canister ?? "")}`).canister;
  const site = el.dataset?.site ?? "";
  if (!canisterId || !site) return;
  try {
    const today = todayDay();
    const stats = await createClient({ canisterId }).stats(site, today - 29, today);
    if (!(Number(stats?.total?.visitors) > 0)) return;
    const todayVisitors = panelDays(stats, "30d").at(-1)?.visitors ?? 0;
    let ignore: string | null = null;
    try {
      ignore = readIgnore?.() ?? null;
    } catch {
      ignore = null;
    }
    const you = showYouLabel({ webdriver, ignore, hostname: hostname ?? "", todayVisitors });
    setHtml(el, renderPanel(stats, { range: "7d", metric: "visitors", you }));
    el.removeAttribute("hidden");
    if (onReady) onReady(stats);
  } catch {
    // stays hidden and empty
  }
}
