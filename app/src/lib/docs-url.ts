const FALLBACK = "https://github.com/yhabib/cloud-engine-analytics#readme";

/** The docs link every app page carries in `<meta name="docs-url">`; never empty. */
export function docsUrl(doc: Pick<Document, "querySelector"> | undefined = globalThis.document): string {
  const content = doc?.querySelector<HTMLMetaElement>('meta[name="docs-url"]')?.content;
  return content?.trim() ? content : FALLBACK;
}

/** The docs link without its fragment, plus `#part`. */
export function docsPart(part: string, docs: string = docsUrl()): string {
  const i = docs.indexOf("#");
  return `${i === -1 ? docs : docs.slice(0, i)}#${part}`;
}
