const SEG = "(?::\\w{1,32}|(?!:)[^?#,\\s/]+)";
const VALID = new RegExp("^(?=.{2,200}$)(?=.*/:)(?:/" + SEG + ")+$");

export function parsePatterns(text: string | null | undefined): string[] {
  return (text || "").split(/[\s,]+/).filter(VALID.test, VALID);
}

export function groupPath(patterns: string[], path: string): string {
  const q = path.replace(/(.)\/$/, "$1");
  if (q[0] !== "/") return path;
  const s = q.slice(1).split("/");
  for (const t of patterns) {
    const ts = t.slice(1).split("/");
    if (ts.length === s.length && ts.every((x, i) => (x[0] === ":" ? s[i] !== "" : x === s[i]))) return t;
  }
  return path;
}
