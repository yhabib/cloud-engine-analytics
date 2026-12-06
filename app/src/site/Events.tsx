import { useMemo } from "preact/hooks";
import { renderEvents } from "../../dashboard/ground.js";
import { Legacy } from "./Legacy.tsx";
import type { SiteStats } from "./types.ts";

// The legacy markup of the events, with the range note above them and the rejected note below.
export function Events(props: { stats: SiteStats; note: string | null }) {
  const html = useMemo(() => renderEvents(props.stats, { note: props.note }), [props.stats, props.note]);
  return <Legacy html={html} />;
}
