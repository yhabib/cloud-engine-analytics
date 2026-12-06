// Links to another host open in a new tab; links inside the app stay in the same tab.
export function outsideLinkAttrs(
  href: string,
  pageUrl: string = globalThis.location?.href ?? "",
): { target?: "_blank"; rel?: string } {
  try {
    const page = new URL(pageUrl);
    const link = new URL(href, pageUrl);
    if ((link.protocol === "http:" || link.protocol === "https:") && link.host !== page.host) {
      return { target: "_blank", rel: "noopener" };
    }
  } catch {
    // An unparsable URL stays a plain link.
  }
  return {};
}
