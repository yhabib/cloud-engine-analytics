import { isoOfDay } from "./shared.ts";

function csvField(value: string | number): string {
  if (typeof value === "number") return String(value);
  const text = /^[=+@\t\r-]/.test(value) ? `'${value}` : value;
  return /[,"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csvText(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows].map((row) => row.map(csvField).join(",") + "\r\n").join("");
}

export function csvFileName(site: string, dimension: string, from: number, to: number): string {
  const safe = site.replace(/[^A-Za-z0-9._-]/g, "-");
  return `${safe}-${dimension}-${isoOfDay(from)}-${isoOfDay(to)}.csv`;
}

export function filterRows<T extends { name: string }>(rows: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  return needle ? rows.filter((row) => row.name.toLowerCase().includes(needle)) : rows;
}
