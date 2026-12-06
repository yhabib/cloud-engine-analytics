import { useMemo } from "preact/hooks";
import { renderPages } from "../../dashboard/ground.js";
import { Legacy } from "./Legacy.tsx";
import type { SiteStats } from "./types.ts";

// The legacy markup of this part of the report.
export function Pages(props: { stats: SiteStats }) {
  const html = useMemo(() => renderPages(props.stats), [props.stats]);
  return <Legacy html={html} />;
}
