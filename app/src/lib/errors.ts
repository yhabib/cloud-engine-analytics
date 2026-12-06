// The text of a failed call, as the page shows it.
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : (error as { message?: unknown } | null)?.message;
  return String(message || error || "Something went wrong.");
}
