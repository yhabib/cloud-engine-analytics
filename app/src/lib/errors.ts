export const NOT_PUBLIC = "This site is private. Sign in to see it.";
export const NO_SITE = "There is no site with this ID.";
export const FILTER_RANGE_TOO_LARGE = "This range holds too many hits for a filter. Select a shorter range.";

// The call did not reach the backend, or the host gave no answer. The text of the agent says nothing to a reader.
export const NO_ANSWER = "The backend did not answer. Try again.";
const TRANSPORT = /^(?:failed to fetch http request|http request failed)/i;

// The original text, for the "Details" of a load that failed.
export function errorDetails(error: unknown): string {
  const message = error instanceof Error ? error.message : (error as { message?: unknown } | null)?.message;
  return String(message || error || "Something went wrong.");
}

// The text of an action that failed, under its form: the original error, because the canister says what is wrong.
export function errorText(error: unknown): string {
  const text = errorDetails(error);
  return TRANSPORT.test(text) ? NO_ANSWER : text;
}

export function isNotAuthorized(error: unknown): boolean {
  return /not authorized/i.test(errorDetails(error));
}

export const isNotOwner = (error: unknown): boolean => /not an owner/i.test(errorDetails(error));

export function isUnknownSite(error: unknown): boolean {
  return /unknown site/i.test(errorDetails(error));
}

// These texts say what to do. A panel shows them with no "Retry" and no "Details".
export const isPlainError = (text: string): boolean =>
  text === NOT_PUBLIC || text === NO_SITE || text === FILTER_RANGE_TOO_LARGE;

export function errorMessage(error: unknown): string {
  const text = errorDetails(error);
  if (/not authorized/i.test(text)) return NOT_PUBLIC;
  if (/unknown site/i.test(text)) return NO_SITE;
  return text;
}
