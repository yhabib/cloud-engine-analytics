import type { ComponentChildren } from "preact";

// The warnings and messages of a page. They lie over the page at the bottom, so that they never push the content.
export function Notices({ children }: { children: ComponentChildren }) {
  return <div class="dash-notices">{children}</div>;
}
