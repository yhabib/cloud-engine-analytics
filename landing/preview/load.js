// Fills the preview element. No DOM globals: the element and dependencies are passed in.
import { parseParams } from "../dashboard/range.js";
import { renderPreview, renderPreviewLoading, renderPreviewUnavailable } from "./render.js";

export async function loadPreview(el, { createClient, todayDay }) {
  const canisterId = parseParams(`?canister=${encodeURIComponent(el.dataset?.canister ?? "")}`).canister;
  const site = el.dataset?.site ?? "";
  if (!canisterId || !site) {
    el.innerHTML = renderPreviewUnavailable();
    return;
  }
  el.innerHTML = renderPreviewLoading();
  try {
    const today = todayDay();
    const stats = await createClient({ canisterId }).stats(site, today - 29, today);
    el.innerHTML = renderPreview(stats, { canisterId, site });
  } catch {
    el.innerHTML = renderPreviewUnavailable();
  }
}
