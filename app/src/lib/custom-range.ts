// The checks of the custom range form. Pure: no DOM.

function isRealDate(text: unknown): boolean {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y = 0, m = 0, d = 0] = text.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 100) date.setUTCFullYear(y);
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// null when valid, else the error text. ISO dates compare as text.
export function checkRange(fromIso: string, toIso: string, { min, max }: { min: string; max: string }): string | null {
  if (!isRealDate(fromIso) || !isRealDate(toIso)) return "Pick both dates.";
  if (fromIso > toIso) return "Pick a start date on or before the end date.";
  if (fromIso < min || toIso > max) return `Pick dates from ${min} to ${max}.`;
  return null;
}
