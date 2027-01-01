// Input validation of the settings forms.
import type { Funnel, Goal } from "@cloud-engine-analytics/shared/api-types.ts";

export function isValidSiteId(id: unknown): id is string {
  return typeof id === "string" && /^[a-z0-9-]{1,64}$/.test(id);
}

// Same rules as the canister: lowercase, drop one trailing '/', http(s) scheme,
// a non-empty host without '/', '?' or '#'.
export function normalizeOrigin(text: unknown): string | null {
  if (typeof text !== "string") return null;
  let s = text.trim().toLowerCase();
  if (s.endsWith("/")) s = s.slice(0, -1);
  let host: string;
  if (s.startsWith("https://")) host = s.slice(8);
  else if (s.startsWith("http://")) host = s.slice(7);
  else return null;
  if (host === "" || /[/?#\s]/.test(host)) return null;
  return s;
}

export function parseOrigins(text: unknown): { origins: string[]; invalid: string[] } {
  const origins: string[] = [];
  const invalid: string[] = [];
  for (const part of String(text ?? "").split(/[\s,]+/)) {
    if (part === "") continue;
    const origin = normalizeOrigin(part);
    if (origin === null) invalid.push(part);
    else if (!origins.includes(origin)) origins.push(origin);
  }
  return { origins, invalid };
}

// Path pattern rule: 2-200 characters, "/" first and not last, non-empty segments, each a
// parameter (":" and 1-32 of A-Za-z0-9_) or a literal (no leading ":", none of ? # , space tab CR LF),
// and at least one parameter.
export function isValidPathPattern(text: unknown): boolean {
  if (typeof text !== "string" || text.length < 2 || text.length > 200) return false;
  if (!text.startsWith("/") || text.endsWith("/")) return false;
  let hasParam = false;
  for (const seg of text.slice(1).split("/")) {
    if (seg === "") return false;
    if (seg.startsWith(":")) {
      if (!/^:[A-Za-z0-9_]{1,32}$/.test(seg)) return false;
      hasParam = true;
    } else if (/[?#, \t\n\r]/.test(seg)) return false;
  }
  return hasParam;
}

export function parsePathPatterns(text: unknown): { patterns: string[]; invalid: string[] } {
  const patterns: string[] = [];
  const invalid: string[] = [];
  for (const part of String(text ?? "").split(/[\s,]+/)) {
    if (part === "") continue;
    if (!isValidPathPattern(part)) invalid.push(part);
    else if (!patterns.includes(part)) patterns.push(part);
  }
  return { patterns, invalid };
}

const ID_RULE = " has 1 to 64 characters: lowercase letters, digits and hyphens.";

// Returns { error, field } (the field to correct) or { id, origins }.
export function validateCreate(
  idText: unknown,
  originsText: unknown,
  sites?: ReadonlyArray<{ id: string }> | null,
): { error: string; field: "id" | "origins" } | { id: string; origins: string[] } {
  const id = String(idText ?? "").trim();
  if (!isValidSiteId(id)) return { error: (id ? "A site ID" : "Enter a site ID. It") + ID_RULE, field: "id" };
  if ((sites || []).some((s) => s.id === id)) return { error: "A site with this ID already exists.", field: "id" };
  const { origins, invalid } = parseOrigins(originsText);
  if (invalid.length > 0) return { error: `Invalid origins: ${invalid.join(", ")}`, field: "origins" };
  if (origins.length === 0) return { error: "A site needs at least one origin.", field: "origins" };
  return { id, origins };
}

// The error to show after an edit: the same one while it is still true, else none. A new error comes only with the
// button, so a person who types gets no message.
export function keptError(error: string, check: { error: string } | object): string {
  return "error" in check && check.error === error ? error : "";
}

// The `aria-invalid` of a field: true while the shown error is about it.
export const invalidField = (error: string, check: { error: string; field: string } | object, field: string) =>
  ("error" in check && check.error === error && check.field === field) || undefined;

// The stored paths have no trailing "index.html", so a typed one would match no page view.
const pagePath = (path: string) => path.replace(/\/index\.html$/, "/");

export function checkGoal(
  input: { name: string; kind: "event" | "path"; value: string; currency: string },
  existing: Goal[],
): { goal: Goal } | { error: string } {
  const name = input.name.trim();
  const value = input.value.trim();
  if (existing.length > 19) return { error: "A site has at most 20 goals." };
  const len = [...name].length;
  if (len < 1 || len > 64) return { error: "A goal name has 1 to 64 characters." };
  if (existing.some((g) => g.name === name)) return { error: "A goal with this name exists." };
  if (value === "") return { error: input.kind === "event" ? "Enter an event name." : "Enter a path." };
  if (input.kind === "path" && value !== "*" && !value.startsWith("/")) return { error: "A path starts with /." };
  const kind = input.kind === "event" ? { event: value } : { path: pagePath(value) };
  let currency: string | null = null;
  if (input.kind === "event") {
    const code = input.currency.trim().toUpperCase();
    if (code !== "") {
      if (!/^[A-Z]{3}$/.test(code)) return { error: "A currency is 3 letters A to Z, for example USD." };
      currency = code;
    }
  }
  return { goal: { name, kind, currency } };
}

export function checkFunnel(
  input: { name: string; steps: { kind: "event" | "path"; value: string }[] },
  existing: Funnel[],
): { funnel: Funnel } | { error: string } {
  const name = input.name.trim();
  if (existing.length >= 10) return { error: "A site has at most 10 funnels." };
  const len = [...name].length;
  if (len < 1 || len > 64) return { error: "A funnel name has 1 to 64 characters." };
  if (existing.some((f) => f.name === name)) return { error: "A funnel with this name exists." };
  if (input.steps.length < 2 || input.steps.length > 8) return { error: "A funnel has 2 to 8 steps." };
  const steps: Funnel["steps"] = [];
  for (const [i, step] of input.steps.entries()) {
    const n = i + 1;
    const value = step.value.trim();
    if (value === "")
      return { error: step.kind === "event" ? `Step ${n}: enter an event name.` : `Step ${n}: enter a path.` };
    if (step.kind === "path" && value !== "*" && !value.startsWith("/"))
      return { error: `Step ${n}: a path starts with / or is *.` };
    steps.push(step.kind === "event" ? { event: value } : { path: pagePath(value) });
  }
  return { funnel: { name, steps } };
}
