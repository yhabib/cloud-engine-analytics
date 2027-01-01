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
