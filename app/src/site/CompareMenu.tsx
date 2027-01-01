import { Menu } from "../components/Menu.tsx";
import { comparedDates, previousPeriod } from "../lib/changes.ts";
import { NOTE_RANGE, RANGES, rangeDays, seriesKind } from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import { RETENTION_DAYS } from "./store.ts";
import type { SiteActions, SiteState } from "./types.ts";

const OPTIONS = [
  ["off", "Off"],
  ["previous", "Previous period"],
  ["year", "Same period last year"],
  ["custom", "Custom period…"],
] as const;

export function CompareMenu({
  state,
  actions,
  onCustom,
}: {
  state: SiteState;
  actions: SiteActions;
  onCustom?: () => void;
}) {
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
  const customDates =
    compare.mode === "custom"
      ? comparedDates(compare.from, seriesKind(range, { ...span, today }) === "hour" ? compare.from : compare.to, today)
      : undefined;
  const items = OPTIONS.map(([value, label]) => ({
    value,
    label,
    checked: value === compare.mode,
    note:
      value === "custom"
        ? customDates
        : value === "off"
          ? undefined
          : (previousPeriod({ ...period, compare: { mode: value } })?.dates ?? "No earlier data"),
  }));
  const name =
    range === "custom"
      ? "these days"
      : RANGES.find(({ id }) => id === range)
          ?.label.toLowerCase()
          .replace(/^last /, "");

  const [long, short] =
    compare.mode === "previous"
      ? ["previous period", "before"]
      : [compare.mode === "year" ? "last year" : customDates, compare.mode === "year" ? "last year" : "custom"];

  return (
    <span title="Compare this period with another one (X)">
      <Menu
        triggerClass="cmp-btn"
        label="Compare with"
        caption={name && `Compare ${name} with`}
        items={items}
        onPick={(value) => {
          const mode = OPTIONS.find(([mode]) => mode === value)?.[0];
          if (mode === "custom") onCustom?.();
          else if (mode) actions.selectCompare({ mode });
        }}
      >
        <span class="cmp-btn-text">
          {compare.mode === "off" ? (
            "No comparison"
          ) : (
            <>
              vs <b>{long}</b>
            </>
          )}
        </span>
        {/* The narrow bar has room for these few letters. The long text stays the name of the button. */}
        <span class="cmp-btn-short" aria-hidden="true" data-text={compare.mode === "off" ? "Compare" : `vs ${short}`} />
      </Menu>
    </span>
  );
}
