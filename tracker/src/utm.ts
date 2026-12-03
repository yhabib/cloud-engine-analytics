export function readUtmSource(search: string): string {
  return new URLSearchParams(search).get("utm_source") || "";
}
