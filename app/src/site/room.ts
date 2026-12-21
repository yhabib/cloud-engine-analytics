import { signedInHint } from "../components/useAuth.ts";
import { readShape } from "../lib/shape.ts";
import type { SiteState } from "./types.ts";

// Two parts that a report can be without: the "What changed" strip and the change line of the tiles. The frame
// cannot know. It reads the shape of the last report of the address (shape-record.ts) and leaves their room out.
export const room = {
  // The height of the strip in the last report of this address, or null.
  strip: null as number | null,
  // The tiles on screen keep the change line. A report with no use for the line keeps this room, so an answer does
  // not move the overview.
  line: true,
};

const remembered = () => (readShape(signedInHint()) ?? {}) as { movers?: unknown; bare?: unknown };

// The frame of the tiles. `wanted`: this view can have a change line.
export function frameLine(wanted: boolean): boolean {
  room.line = wanted && remembered().bare !== true;
  return room.line;
}

// The frame of the strip. `asked`: this view can have a strip.
export function frameSlot(asked: boolean): boolean {
  const h = remembered().movers;
  room.strip = typeof h === "number" && h > 0 && h < 400 ? h : null;
  return asked && h !== 0;
}

// The period before was read by day, and it has no visitors. A failed read or a comparison by hour is not "no data".
export const noDataBefore = (state: SiteState) =>
  state.previousRows?.kind === "days" && !state.previousUnread && !(Number(state.previous?.total?.visitors) > 0);
