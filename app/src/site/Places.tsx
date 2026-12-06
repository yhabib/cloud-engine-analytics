import { useMemo } from "preact/hooks";
import { renderPlaces } from "../../dashboard/ground.js";
import { Legacy } from "./Legacy.tsx";
import type { SiteStats } from "./types.ts";

// The legacy markup of this part of the report.
export function Places(props: { stats: SiteStats }) {
  const html = useMemo(() => renderPlaces(props.stats), [props.stats]);
  return <Legacy html={html} />;
}
