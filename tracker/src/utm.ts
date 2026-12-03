export type Utm = { source?: string; medium?: string; campaign?: string; term?: string; content?: string };

const KEYS = ["source", "medium", "campaign", "term", "content"] as const;

export function readUtm(search: string): Utm {
  const params = new URLSearchParams(search);
  const utm: Utm = {};
  for (const key of KEYS) {
    const value = params.get("utm_" + key);
    if (value) utm[key] = value;
  }
  return utm;
}
