import { useLayoutEffect, useRef } from "preact/hooks";
import { init as initTabs } from "@cloud-engine-analytics/shared/ui/tabs.ts";
import { type Html, setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { initMap } from "../../dashboard/map.js";

// Shows the markup of a legacy part. Tabs and the map are wired after it is set.
// The markup is set again only when it changes, so a refresh keeps the chosen tab.
export function Legacy(props: { html: Html; class?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const markup = String(props.html);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || shown.current === markup) return;
    shown.current = markup;
    setHtml(el, props.html);
    initTabs(el);
    initMap(el);
  }, [markup, props.html]);
  return <div ref={ref} class={props.class} style="display: contents" />;
}
