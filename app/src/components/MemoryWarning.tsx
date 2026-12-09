import { useEffect, useState } from "preact/hooks";
import { docsUrl } from "../lib/docs-url.ts";
import { formatBytes } from "../lib/canister-status.ts";
import { memoryDocsUrl, memoryWarning, type MemoryResources } from "../lib/memory.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import type { FullClient } from "../lib/shared.ts";

export function MemoryText({ r }: { r: MemoryResources }) {
  const limit = r.memoryLimitBytes;
  const href = memoryDocsUrl(docsUrl());
  return (
    <>
      <span>
        The analytics canister is low on memory: {formatBytes(r.memoryBytes)}
        {limit !== null ? ` of ${formatBytes(limit)}` : ""} used.
        {r.lowMemory === true ? " New page views are not counted until memory is freed." : ""}
      </span>{" "}
      <a href={href} {...outsideLinkAttrs(href)}>
        What to do
      </a>
    </>
  );
}

// A banner for owners when the canister runs low on memory. Renders nothing for viewers, on errors and below the limit.
export function MemoryWarning({ client, signedIn }: { client: FullClient | null; signedIn: boolean }) {
  const [r, setR] = useState<MemoryResources | null>(null);

  useEffect(() => {
    if (!client || !signedIn) {
      setR(null);
      return;
    }
    let live = true;
    client.resources().then(
      (res) => live && setR(res),
      () => live && setR(null),
    );
    return () => {
      live = false;
    };
  }, [client, signedIn]);

  if (!r || !memoryWarning(r)) return null;
  return (
    <div class="memory-warning" role="alert" data-memory-warning>
      <MemoryText r={r} />
    </div>
  );
}
