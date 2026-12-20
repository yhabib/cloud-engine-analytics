// The data and the canvas of the share picture. The Share menu loads this module on its first open.
import { durationTotals } from "@cloud-engine-analytics/shared/metrics.ts";
import { headline, subline } from "../lib/headline.ts";
import { partialIndex, seriesValues } from "../lib/plot.ts";
import { chartMetric, kindOf, seriesOf } from "../lib/series.ts";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  type CardTheme,
  type ShareCardInput,
  shareCard,
  shareFileName,
  shareSummary,
} from "../lib/share-card.ts";
import { CUSTOM_RANGE, formatMetric, isoOfDay, METRICS, metricValue, NOTE_RANGE } from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import type { SiteState } from "./types.ts";

const DAY_MS = 86400000;
const fullDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const shortDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const dateOf = (day: number) => new Date(day * DAY_MS);

// "Dec 20, 2026", "Nov 21 to Dec 20, 2026" or "Dec 21, 2025 to Dec 20, 2026".
function periodText(from: number, to: number): string {
  if (from === to) return fullDay.format(dateOf(to));
  const sameYear = dateOf(from).getUTCFullYear() === dateOf(to).getUTCFullYear();
  return `${(sameYear ? shortDay : fullDay).format(dateOf(from))} to ${fullDay.format(dateOf(to))}`;
}

export type ShareData = { summary: string; fileName: string; card: Omit<ShareCardInput, "theme"> };

/** What the Share menu gives for the view on the page; null with no report. */
export function shareData(state: SiteState): ShareData | null {
  const { stats, site, from, to } = state;
  if (!stats || from === null || to === null) return null;
  const today = siteToday(state.siteZone);
  const kind = kindOf(state, today);
  const metric = chartMetric(state, kind);
  const { seconds, durationSessions } = durationTotals(stats.days, stats.durations);
  const total = { ...stats.total, seconds, durationSessions };

  let head = headline({ rangeId: state.range, metric, total, live: state.live ?? state.realtime?.live ?? 0 });
  if (state.range === CUSTOM_RANGE.id || state.range === NOTE_RANGE) {
    const phrase =
      from === to
        ? `on ${fullDay.format(dateOf(to))}`
        : `from ${fullDay.format(dateOf(from))} to ${fullDay.format(dateOf(to))}`;
    head = { ...head, lead: "", phrase };
  }

  const byDay = kind === "day" || kind === "month";
  const previousRows = state.previousRows?.kind === "days" ? state.previousRows : null;
  const before = previousRows && byDay ? durationTotals(previousRows.days, previousRows.durations) : null;
  const previous = state.previous?.total
    ? { ...state.previous.total, ...(before && { seconds: before.seconds, durationSessions: before.durationSessions }) }
    : null;
  const line =
    state.range === "realtime"
      ? null
      : subline({
          rangeId: state.range,
          metric,
          current: state.current?.total ? { ...state.current.total, seconds, durationSessions } : total,
          previous,
          compared: state.compared?.label ?? null,
        });

  const series = seriesOf(state, kind, today, Date.now());
  return {
    summary: shareSummary(site, head, line),
    fileName: shareFileName(site, isoOfDay(from), isoOfDay(to)),
    card: {
      site,
      summary: shareSummary(site, head, line),
      tiles: METRICS.map(({ id, unit }) => ({
        label: unit.charAt(0).toUpperCase() + unit.slice(1),
        value: formatMetric(metricValue(total, id), id),
      })),
      values: seriesValues(series, metric),
      partial: kind ? partialIndex(series, kind, today, Date.now()) : -1,
      period: periodText(from, to),
    },
  };
}

// The colour of a custom property as the canvas can read it.
function colourOf(root: Element, name: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  root.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

/** The 1200 x 630 PNG of the card, in the theme and the font of the page. */
export async function drawCard(card: ShareData["card"]): Promise<Blob> {
  const root = document.querySelector(".dash") ?? document.body;
  const family = getComputedStyle(root).fontFamily;
  const theme: CardTheme = {
    paper: colourOf(root, "--dash-paper"),
    ink: colourOf(root, "--dash-ink"),
    ink2: colourOf(root, "--dash-ink-2"),
    ink3: colourOf(root, "--dash-ink-3"),
    rule: colourOf(root, "--dash-rule"),
    data: colourOf(root, "--dash-data"),
  };
  const font = (size: number, weight: number) => `${weight} ${size}px ${family}`;
  await document.fonts.ready;
  await Promise.all([400, 500, 600].map((weight) => document.fonts.load(font(20, weight)).catch(() => [])));

  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the picture.");
  const measure = (text: string, size: number, weight: number) => {
    ctx.font = font(size, weight);
    return ctx.measureText(text).width;
  };
  for (const command of shareCard({ ...card, theme }, measure)) {
    ctx.fillStyle = command.fill;
    if (command.kind === "text") {
      ctx.font = font(command.size, command.weight);
      ctx.textAlign = command.align ?? "left";
      ctx.fillText(command.text, command.x, command.y);
      continue;
    }
    ctx.globalAlpha = command.alpha ?? 1;
    ctx.beginPath();
    if (command.radius) {
      ctx.roundRect(command.x, command.y, command.width, command.height, [command.radius, command.radius, 0, 0]);
    } else ctx.rect(command.x, command.y, command.width, command.height);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("This browser cannot make the picture."))),
      "image/png",
    );
  });
}
