export function convert(geojson: unknown): { viewBox: string; shapes: Record<string, string> };
export function render(parts: { viewBox: string; shapes: Record<string, string> }, inputName?: string): string;
