import { useMemo } from "preact/hooks";
import { renderDevices } from "../../dashboard/ground.js";
import { Legacy } from "./Legacy.tsx";
import type { SiteStats } from "./types.ts";

// The legacy markup of this part of the report.
export function Devices(props: { stats: SiteStats }) {
  const html = useMemo(() => renderDevices(props.stats), [props.stats]);
  return <Legacy html={html} />;
}
