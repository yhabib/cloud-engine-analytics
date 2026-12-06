const names = new Intl.DisplayNames(["en"], { type: "language" });

export function languageName(key: string): string {
  if (key === "" || key === "(none)") return "Unknown";
  try {
    return names.of(key) || key;
  } catch (error) {
    if (error instanceof RangeError) return key;
    throw error;
  }
}
