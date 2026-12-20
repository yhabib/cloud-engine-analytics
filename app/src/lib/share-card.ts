// The layout of the share picture: input data to a list of draw commands. Pure module: no DOM, no canvas.
import { type Headline, headlineText, type Subline } from "./headline.ts";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

export type CardTheme = { paper: string; ink: string; ink2: string; ink3: string; rule: string; data: string };

export type DrawCommand =
  | { kind: "rect"; x: number; y: number; width: number; height: number; fill: string; radius?: number; alpha?: number }
  | {
      kind: "text";
      x: number;
      // The baseline.
      y: number;
      text: string;
      size: number;
      weight: number;
      fill: string;
      align?: "left" | "right";
    };

export type ShareCardInput = {
  site: string;
  summary: string;
  // The six tiles: the label and the value as shown on the page.
  tiles: readonly { label: string; value: string }[];
  // One value for each bucket of the chart; null for a bucket with no value.
  values: readonly (number | null)[];
  // The index of the bucket that still fills, or -1.
  partial: number;
  // "Nov 21 to Dec 20, 2026"
  period: string;
  theme: CardTheme;
};

// The width of a text at a font size and weight; the canvas gives it in the browser.
export type Measure = (text: string, size: number, weight: number) => number;

const PAD = 64;
const INNER = CARD_WIDTH - 2 * PAD;
const SUMMARY_SIZES = [56, 44] as const;
const SUMMARY_ROOM = 200;
const TILE_LABEL_Y = 318;
const TILE_VALUE_Y = 362;
const BARS_TOP = 400;
const BARS_BOTTOM = 536;
const FOOT_Y = 584;

/** "landing had 18,578 visitors in the last 30 days. Up 19% on the 30 days before." */
export function shareSummary(site: string, headline: Headline, subline: Subline | null): string {
  const first = headlineText(site, headline);
  return subline?.change ? `${first} ${subline.change.text}${subline.rest}` : first;
}

/** "<site>-<from>-<to>.png", with ISO days. */
export const shareFileName = (site: string, fromIso: string, toIso: string): string =>
  `${site}-${fromIso}-${toIso}.png`;

export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// The largest size at which the summary fits its room; at the smallest size the last line is cut with "…".
function summaryLines(text: string, measure: Measure): { size: number; lineHeight: number; lines: string[] } {
  for (const size of SUMMARY_SIZES) {
    const lineHeight = Math.round(size * 1.16);
    const max = Math.floor(SUMMARY_ROOM / lineHeight);
    const lines = wrapText(text, INNER, (t) => measure(t, size, 500));
    if (lines.length <= max) return { size, lineHeight, lines };
    if (size === SUMMARY_SIZES[SUMMARY_SIZES.length - 1]) {
      const kept = lines.slice(0, max);
      let last = `${kept[max - 1]}…`;
      while (last.length > 1 && measure(last, size, 500) > INNER) last = `${last.slice(0, -2).trimEnd()}…`;
      kept[max - 1] = last;
      return { size, lineHeight, lines: kept };
    }
  }
  return { size: SUMMARY_SIZES[0], lineHeight: 65, lines: [] };
}

/** The draw commands of the 1200 x 630 picture, from the back to the front. */
export function shareCard(input: ShareCardInput, measure: Measure): DrawCommand[] {
  const { theme } = input;
  const out: DrawCommand[] = [{ kind: "rect", x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT, fill: theme.paper }];

  const summary = summaryLines(input.summary, measure);
  summary.lines.forEach((text, i) => {
    out.push({
      kind: "text",
      x: PAD,
      y: PAD + summary.size * 0.82 + i * summary.lineHeight,
      text,
      size: summary.size,
      weight: 500,
      fill: theme.ink,
    });
  });

  const column = INNER / Math.max(1, input.tiles.length);
  input.tiles.forEach((tile, i) => {
    const x = PAD + i * column;
    out.push({ kind: "text", x, y: TILE_LABEL_Y, text: tile.label, size: 18, weight: 400, fill: theme.ink2 });
    out.push({ kind: "text", x, y: TILE_VALUE_Y, text: tile.value, size: 36, weight: 500, fill: theme.ink });
  });

  const count = input.values.length;
  const slot = count > 0 ? INNER / count : 0;
  const barWidth = Math.min(40, Math.max(3, slot * 0.62));
  const top = Math.max(1, ...input.values.map((v) => v ?? 0));
  const room = BARS_BOTTOM - BARS_TOP;
  input.values.forEach((value, i) => {
    const n = value ?? 0;
    const height = n > 0 ? Math.max(2, (n / top) * room) : 0;
    out.push({
      kind: "rect",
      x: PAD + i * slot + (slot - barWidth) / 2,
      y: BARS_BOTTOM - height,
      width: barWidth,
      height,
      fill: theme.data,
      radius: 3,
      alpha: i === input.partial ? 0.55 : undefined,
    });
  });
  out.push({ kind: "rect", x: PAD, y: BARS_BOTTOM, width: INNER, height: 2, fill: theme.rule });

  out.push({ kind: "text", x: PAD, y: FOOT_Y, text: input.site, size: 22, weight: 600, fill: theme.ink });
  out.push({
    kind: "text",
    x: CARD_WIDTH - PAD,
    y: FOOT_Y,
    text: input.period,
    size: 22,
    weight: 400,
    fill: theme.ink3,
    align: "right",
  });
  return out;
}
