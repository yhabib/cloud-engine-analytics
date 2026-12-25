const FALLBACK = "https://github.com/yhabib/cloud-engine-analytics#readme";

/** The docs link every app page carries in `<meta name="docs-url">`; never empty. */
export function docsUrl(doc: Pick<Document, "querySelector"> | undefined = globalThis.document): string {
  const content = doc?.querySelector<HTMLMetaElement>('meta[name="docs-url"]')?.content;
  return content?.trim() ? content : FALLBACK;
}

// The README has the same parts under other names. A release build has no landing page, so its docs link is the README.
const README_PARTS: Record<string, string> = {
  "origins-title": "sites",
  "csp-title": "tracker",
  "optout-title": "keep-your-own-visits-out",
  "docs-localhost": "test-on-localhost",
  "docs-auto-events": "outbound-links-and-downloads",
};

/** The docs link without its fragment, plus `#part`. On the README, the heading that covers the part. */
export function docsPart(part: string, docs: string = docsUrl()): string {
  const i = docs.indexOf("#");
  const base = i === -1 ? docs : docs.slice(0, i);
  return `${base}#${base === FALLBACK.slice(0, FALLBACK.indexOf("#")) ? (README_PARTS[part] ?? part) : part}`;
}
