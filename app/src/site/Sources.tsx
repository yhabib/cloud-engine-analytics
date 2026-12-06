import { useMemo } from "preact/hooks";
import { renderSources } from "../../dashboard/ground.js";
import { Legacy } from "./Legacy.tsx";
import type { SiteStats } from "./types.ts";

// The legacy markup of this part of the report.
export function Sources(props: { stats: SiteStats }) {
  const html = useMemo(() => renderSources(props.stats), [props.stats]);
  return <Legacy html={html} />;
}
