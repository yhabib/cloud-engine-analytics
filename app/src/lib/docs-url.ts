const FALLBACK = "https://github.com/yhabib/cloud-engine-analytics#readme";

/** The docs link every app page carries in `<meta name="docs-url">`; never empty. */
export function docsUrl(doc: Pick<Document, "querySelector"> | undefined = globalThis.document): string {
  const content = doc?.querySelector<HTMLMetaElement>('meta[name="docs-url"]')?.content;
  return content?.trim() ? content : FALLBACK;
}

// A release build has no landing page, so its docs link is the README. The files in `docs/` have the same parts under other names.
const REPO_PARTS: Record<string, string> = {
  "origins-title": "canister.md#sites",
  "csp-title": "tracker.md#tracker",
  "optout-title": "tracker.md#keep-your-own-visits-out",
  "docs-localhost": "tracker.md#test-on-localhost",
  "docs-auto-events": "tracker.md#outbound-links-and-downloads",
  memory: "canister.md#memory",
};

/** The docs link without its fragment, plus `#part`. In a release build, the heading in `docs/` that covers the part. */
export function docsPart(part: string, docs: string = docsUrl()): string {
  const i = docs.indexOf("#");
  const base = i === -1 ? docs : docs.slice(0, i);
  const target = base === FALLBACK.slice(0, FALLBACK.indexOf("#")) ? REPO_PARTS[part] : undefined;
  return target ? `${base}/blob/main/docs/${target}` : `${base}#${part}`;
}
