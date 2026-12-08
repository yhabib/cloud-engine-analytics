const SEG = "(?::\\w{1,32}|(?!:)[^?#,\\s/]+)";
const VALID = new RegExp("^(?=.{2,200}$)(?=.*/:)(?:/" + SEG + ")+$");
const tokens = (text: string | null | undefined) => (text || "").split(/[\s,]+/);

export function parsePatterns(text: string | null | undefined): string[] {
  return tokens(text).filter(VALID.test, VALID);
}

export const parseExclude = (text: string | null | undefined): RegExp[] =>
  tokens(text)
    .filter((r) => r[0] === "/")
    .slice(0, 30)
    .map((r) =>
      RegExp(
        "^" + r.replace(/\*+|[.+?^${}()|[\]\\]/g, (c) => (c[0] === "*" ? (c[1] ? ".*" : "[^/]*") : "\\" + c)) + "$",
      ),
    );

const trim = (p: string) => p.replace(/(.)\/$/, "$1");

export const isExcluded = (rules: RegExp[], path: string): boolean => rules.some((r) => r.test(trim(path)));

export function groupPath(patterns: string[], path: string): string {
  const q = trim(path);
  if (q[0] !== "/") return path;
  const s = q.slice(1).split("/");
  for (const t of patterns) {
    const ts = t.slice(1).split("/");
    if (ts.length === s.length && ts.every((x, i) => (x[0] === ":" ? s[i] !== "" : x === s[i]))) return t;
  }
  return path;
}
