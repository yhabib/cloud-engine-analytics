// Fills the preview element. No DOM globals: the element and dependencies are passed in.
// The mount stays hidden and empty unless the stats load and have visitors.
import { parseParams } from "@cloud-engine-analytics/shared/range.js";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { renderPreview } from "./render.ts";
import type { Stats } from "./render.ts";

/** The members of the preview element that loadPreview uses. */
export interface PreviewElement {
  dataset?: { canister?: string; site?: string };
  innerHTML: string;
  removeAttribute(name: string): void;
}

export interface PreviewDeps {
  createClient(options: { canisterId: string }): { stats(site: string, from: number, to: number): Promise<Stats> };
  todayDay(): number;
  onReady?(stats: Stats): void;
}

export async function loadPreview(el: PreviewElement, { createClient, todayDay, onReady }: PreviewDeps): Promise<void> {
  const canisterId = parseParams(`?canister=${encodeURIComponent(el.dataset?.canister ?? "")}`).canister;
  const site = el.dataset?.site ?? "";
  if (!canisterId || !site) return;
  try {
    const today = todayDay();
    const stats = await createClient({ canisterId }).stats(site, today - 29, today);
    if (!(Number(stats?.total?.visitors) > 0)) return;
    setHtml(el, renderPreview(stats));
    el.removeAttribute("hidden");
    if (onReady) onReady(stats);
  } catch {
    // stays hidden and empty
  }
}
