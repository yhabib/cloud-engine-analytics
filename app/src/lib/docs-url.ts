const FALLBACK = "https://github.com/yhabib/cloud-engine-analytics#readme";

/** The docs link every app page carries in `<meta name="docs-url">`; never empty. */
export function docsUrl(doc: Pick<Document, "querySelector"> | undefined = globalThis.document): string {
  const content = doc?.querySelector<HTMLMetaElement>('meta[name="docs-url"]')?.content;
  return content?.trim() ? content : FALLBACK;
}
