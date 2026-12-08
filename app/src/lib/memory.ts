// The memory warning of the dashboard. Pure: no DOM.

export type MemoryResources = {
  memoryBytes: number;
  memoryLimitBytes: number | null;
  lowMemory: boolean | null;
};

export const MEMORY_WARNING_RATIO = 0.8;

/** True while the guard is on, or when the memory used reaches 80 % of a known limit. */
export function memoryWarning(r: MemoryResources): boolean {
  if (r.lowMemory === true) return true;
  const limit = r.memoryLimitBytes;
  return typeof limit === "number" && limit > 0 && r.memoryBytes >= MEMORY_WARNING_RATIO * limit;
}

/** memoryBytes / memoryLimitBytes; null without a limit (null or 0). */
export function memoryShare(r: MemoryResources): number | null {
  const limit = r.memoryLimitBytes;
  return typeof limit === "number" && limit > 0 ? r.memoryBytes / limit : null;
}

/** The docs URL without its fragment, plus `#memory`. */
export function memoryDocsUrl(docs: string): string {
  const i = docs.indexOf("#");
  return `${i === -1 ? docs : docs.slice(0, i)}#memory`;
}
