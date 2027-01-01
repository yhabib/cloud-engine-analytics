// What the browser remembers from the last page, so the header of the next page has its shape from the start.
// "signed-in": the last known sign-in state. "viewer": the signed-in identity is not an owner. They hold no identity.
type Hint = "signed-in" | "viewer";

export function readHint(key: Hint): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeHint(key: Hint, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    // No storage: the header takes its shape when the page knows the answer.
  }
}

export const signedInHint = (): boolean => readHint("signed-in");

// True for a signed-in identity that is not an owner. Undefined: not known, so the page must not write the hint.
// `owner`: the answer of the canister for this identity. `hasOwner`: false on a canister that has no owner yet.
export function isViewer(
  auth: { ready: boolean; signedIn: boolean },
  owner: boolean | undefined,
  hasOwner: boolean | null,
): boolean | undefined {
  if (!auth.ready) return undefined;
  return auth.signedIn && (owner === undefined ? undefined : !owner && hasOwner !== false);
}
