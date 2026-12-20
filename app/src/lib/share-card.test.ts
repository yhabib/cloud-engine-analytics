import { describe, expect, it } from "vitest";
import { headline, subline } from "./headline.ts";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  type DrawCommand,
  shareCard,
  shareFileName,
  shareSummary,
  wrapText,
} from "./share-card.ts";

const theme = { paper: "#fff", ink: "#111", ink2: "#555", ink3: "#777", rule: "#ddd", data: "#3451d1" };
// Each letter is half as wide as the font size.
const measure = (text: string, size: number) => (text.length * size) / 2;
const tiles = ["Visitors", "Page views", "Sessions", "Views per session", "Bounce rate", "Visit duration"].map(
  (label, i) => ({ label, value: String(i + 1) }),
);
const input = {
  site: "landing",
  summary: "landing had 18,578 visitors in the last 30 days. Up 19% on the 30 days before.",
  tiles,
  values: [4, 0, null, 8, 2],
  partial: 4,
  period: "Nov 21 to Dec 20, 2026",
  theme,
};
const rects = (commands: DrawCommand[]) => commands.filter((c) => c.kind === "rect");
const texts = (commands: DrawCommand[]) => commands.filter((c) => c.kind === "text");

describe("shareCard", () => {
  it("draws one bar for each bucket, in the data colour", () => {
    const bars = rects(shareCard(input, measure)).filter((c) => c.fill === theme.data);
    expect(bars).toHaveLength(input.values.length);
    expect(bars.map((b) => Math.round(b.height))).toEqual([68, 0, 0, 136, 34]);
    expect(bars.map((b) => b.alpha)).toEqual([undefined, undefined, undefined, undefined, 0.55]);
    expect(bars.every((b) => b.width === 40)).toBe(true);
  });

  it("holds the summary, the six tiles, the site and the period", () => {
    const all = texts(shareCard(input, measure));
    const summary = all.filter((t) => t.size === 56).map((t) => t.text);
    expect(summary.join(" ")).toBe(input.summary);
    for (const tile of tiles) {
      expect(all.some((t) => t.text === tile.label)).toBe(true);
      expect(all.some((t) => t.text === tile.value && t.size === 36)).toBe(true);
    }
    expect(all.at(-2)).toMatchObject({ text: "landing" });
    expect(all.at(-1)).toMatchObject({ text: "Nov 21 to Dec 20, 2026", align: "right" });
  });

  it("starts with the ground and keeps each command inside the picture", () => {
    const commands = shareCard(input, measure);
    expect(commands[0]).toEqual({
      kind: "rect",
      x: 0,
      y: 0,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      fill: theme.paper,
    });
    for (const c of commands) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(CARD_WIDTH);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThanOrEqual(CARD_HEIGHT);
    }
  });

  it("uses the smaller size for a long summary and cuts what still does not fit", () => {
    const long = shareCard({ ...input, summary: `${input.summary} ${input.summary}` }, measure);
    expect(texts(long).some((t) => t.size === 44)).toBe(true);
    const tooLong = texts(shareCard({ ...input, summary: Array(12).fill(input.summary).join(" ") }, measure)).filter(
      (t) => t.size === 44,
    );
    expect(tooLong).toHaveLength(3);
    expect(tooLong.at(-1)?.text.endsWith("…")).toBe(true);
  });

  it("draws thin bars for many buckets and no bar for none", () => {
    const many = rects(shareCard({ ...input, values: Array(365).fill(1), partial: -1 }, measure)).filter(
      (c) => c.fill === theme.data,
    );
    expect(many).toHaveLength(365);
    expect(many[0].width).toBe(3);
    expect(
      rects(shareCard({ ...input, values: [], partial: -1 }, measure)).filter((c) => c.fill === theme.data),
    ).toEqual([]);
  });
});

describe("wrapText", () => {
  it("breaks between words and keeps a word that is too long on its own line", () => {
    expect(wrapText("one two three", 7, (t) => t.length)).toEqual(["one two", "three"]);
    expect(wrapText("abcdefghij k", 4, (t) => t.length)).toEqual(["abcdefghij", "k"]);
    expect(wrapText("  ", 4, (t) => t.length)).toEqual([]);
  });
});

describe("shareSummary", () => {
  const total = { visitors: 18578, views: 0, sessions: 0, bounces: 0 };
  it("joins the headline and the change", () => {
    const h = headline({ rangeId: "30d", metric: "visitors", total });
    const s = subline({
      rangeId: "30d",
      metric: "visitors",
      current: total,
      previous: { ...total, visitors: 15612 },
      compared: "the 30 days before",
    });
    expect(shareSummary("landing", h, s)).toBe(
      "landing had 18,578 visitors in the last 30 days. Up 19% on the 30 days before.",
    );
  });

  it("is the headline alone with no comparison", () => {
    const h = headline({ rangeId: "30d", metric: "visitors", total });
    const s = subline({ rangeId: "30d", metric: "visitors", current: total, previous: null, compared: null });
    expect(shareSummary("landing", h, s)).toBe("landing had 18,578 visitors in the last 30 days.");
    expect(shareSummary("landing", h, null)).toBe("landing had 18,578 visitors in the last 30 days.");
  });
});

describe("shareFileName", () => {
  it("names the file after the site and the days", () => {
    expect(shareFileName("landing", "2026-11-21", "2026-12-20")).toBe("landing-2026-11-21-2026-12-20.png");
  });
});
