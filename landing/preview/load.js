// Fills the preview element. No DOM globals: the element and dependencies are passed in.
// The mount stays hidden and empty unless the stats load and have visitors.
import { parseParams } from "@cloud-engine-analytics/shared/range.js";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.js";
import { renderPreview } from "./render.js";

export async function loadPreview(el, { createClient, todayDay, onReady }) {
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
