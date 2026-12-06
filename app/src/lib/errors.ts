export const NOT_PUBLIC = "This site is not public. Sign in as an owner to see it.";
export const NO_SITE = "There is no site with this ID.";

// Settings shows the original error from a failed operation.
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : (error as { message?: unknown } | null)?.message;
  return String(message || error || "Something went wrong.");
}

function rawText(error: unknown): string {
  const message =
    error !== null && typeof error === "object" && "message" in error
      ? (error as { message?: unknown }).message
      : undefined;
  return String(message || error || "");
}

export function isNotAuthorized(error: unknown): boolean {
  return /not authorized/i.test(rawText(error));
}

export function isUnknownSite(error: unknown): boolean {
  return /unknown site/i.test(rawText(error));
}

export function errorMessage(error: unknown): string {
  const text = rawText(error) || "Something went wrong.";
  if (/not authorized/i.test(text)) return NOT_PUBLIC;
  if (/unknown site/i.test(text)) return NO_SITE;
  return text;
}
