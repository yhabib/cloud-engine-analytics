// Fills the panel element. No DOM globals: the element and dependencies are passed in.
// The page already holds the frame of the panel. This replaces it with the numbers, or with a line that says
// that the numbers are not available.
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { panelDays, renderPanel, showYouLabel } from "./render.ts";
import type { PanelStats } from "./render.ts";

/** The members of the preview element that loadPreview uses. */
export interface PreviewElement {
  dataset?: { canister?: string; site?: string };
  innerHTML: string;
}

export interface PreviewDeps {
  createClient(options: { canisterId: string }): { stats(site: string, from: number, to: number): Promise<PanelStats> };
  todayDay(): number;
  /** Called with the stats and the "you" label state after the numbers are on the page. */
  onReady?(stats: PanelStats, you: boolean): void;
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
  const view = { range: "30d", metric: "visitors" } as const;
  let stats: PanelStats;
  try {
    // build.ts writes a valid canister ID or an empty string.
    const canisterId = el.dataset?.canister ?? "";
    const site = el.dataset?.site ?? "";
    if (!canisterId || !site) throw new Error("no canister");
    const today = todayDay();
    stats = await createClient({ canisterId }).stats(site, today - 29, today);
  } catch {
    setHtml(el, renderPanel(null, { ...view, status: "failed" }));
    return;
  }
  const todayVisitors = panelDays(stats, "30d").at(-1)?.visitors ?? 0;
  let ignore: string | null = null;
  try {
    ignore = readIgnore?.() ?? null;
  } catch {
    ignore = null;
  }
  const you = showYouLabel({ webdriver, ignore, hostname: hostname ?? "", todayVisitors });
  setHtml(el, renderPanel(stats, { ...view, you }));
  if (onReady) onReady(stats, you);
}
