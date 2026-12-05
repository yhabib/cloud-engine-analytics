const SEG = "(?::\\w{1,32}|(?!:)[^?#, \\t\\r\\n/]+)";
const VALID = new RegExp("^(?=.{2,200}$)(?=.*/:)(?:/" + SEG + ")+$");

export function parsePatterns(text: string | null | undefined): string[] {
  return (text || "").split(/[\s,]+/).filter((p) => VALID.test(p));
}

export function groupPath(patterns: string[], path: string): string {
  const q = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (q[0] !== "/") return path;
  const s = q.slice(1).split("/");
  for (const t of patterns) {
    const ts = t.slice(1).split("/");
    if (ts.length === s.length && ts.every((x, i) => (x[0] === ":" ? s[i] !== "" : x === s[i]))) return t;
  }
  return path;
}
