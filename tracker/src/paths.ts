const SEG = "(?::\\w{1,32}|(?!:)[^?#,\\s/]+)";
const VALID = new RegExp("^(?=.{2,200}$)(?=.*/:)(?:/" + SEG + ")+$");
const tokens = (text: string | null | undefined) =>
  (text || "").split(/[\s,]+/);

export function parsePatterns(text: string | null | undefined): string[] {
  return tokens(text).filter(VALID.test, VALID);
}

export function parseExclude(text: string | null | undefined): RegExp[] {
  return tokens(text)
    .filter((r) => r[0] === "/")
    .slice(0, 30)
    .map(
      (r) =>
        new RegExp(
          "^" +
            r.replace(/\*+|[.+?^${}()|[\]\\]/g, (c) =>
              c === "*" ? "[^/]*" : c[0] === "*" ? ".*" : "\\" + c,
            ) +
            "$",
        ),
    );
}

export function isExcluded(rules: RegExp[], path: string): boolean {
  const q = path.replace(/(.)\/$/, "$1");
  return rules.some((r) => r.test(q));
}

export function groupPath(patterns: string[], path: string): string {
  const q = path.replace(/(.)\/$/, "$1");
  if (q[0] !== "/") return path;
  const s = q.slice(1).split("/");
  for (const t of patterns) {
    const ts = t.slice(1).split("/");
    if (
      ts.length === s.length &&
      ts.every((x, i) => (x[0] === ":" ? s[i] !== "" : x === s[i]))
    )
      return t;
  }
  return path;
}
