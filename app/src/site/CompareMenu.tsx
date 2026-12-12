import { Menu } from "../components/Menu.tsx";
import { type Compare, previousPeriod } from "../lib/changes.ts";
import { NOTE_RANGE, RANGES, rangeDays } from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import { RETENTION_DAYS } from "./store.ts";
import type { SiteActions, SiteState } from "./types.ts";

const OPTIONS = [
  { value: "off", label: "Off" },
  { value: "previous", label: "Previous period" },
  { value: "year", label: "Same period last year" },
] as const;

export function CompareMenu({ state, actions }: { state: SiteState; actions: SiteActions; onCustom?: () => void }) {
  const { range, siteZone, compare } = state;
  if (range === "realtime" || range === NOTE_RANGE) return null;

  const nowMs = Date.now();
  const today = siteToday(siteZone, nowMs);
  const span =
    range === "custom" && state.from !== null && state.to !== null
      ? { from: state.from, to: state.to }
      : rangeDays(range, today);
  const period = {
    rangeId: range,
    ...span,
    today,
    nowMs,
    oldestDay: today - (RETENTION_DAYS - 1),
    offsets: siteZone.offsets,
  };
  const items = OPTIONS.map(({ value, label }) => ({
    value,
    label,
    checked: value === compare.mode,
    note:
      value === "off"
        ? undefined
        : (previousPeriod({ ...period, compare: { mode: value } })?.dates ?? "No earlier data"),
  }));
  const name =
    range === "custom"
      ? "these days"
      : RANGES.find(({ id }) => id === range)
          ?.label.toLowerCase()
          .replace(/^last /, "");

  return (
    <span title="Compare this period with another one (X)">
      <Menu
        triggerClass="cmp-btn"
        label="Compare with"
        caption={name && `Compare ${name} with`}
        items={items}
        onPick={(mode) => actions.selectCompare({ mode: mode as Compare["mode"] })}
      >
        {compare.mode === "off" ? (
          "No comparison"
        ) : (
          <>
            vs <b>{compare.mode === "previous" ? "previous period" : "last year"}</b>
          </>
        )}
      </Menu>
    </span>
  );
}
