import { useEffect, useState } from "preact/hooks";
import { installSnippet } from "../lib/onboarding.ts";
import {
  changeDirection,
  formatChange,
  formatCount,
  OVERVIEW_DAYS,
  SILENT_MIN_VIEWS,
  type SiteSummary,
} from "../lib/overview.ts";
import { type FullClient, sitePath } from "../lib/shared.ts";
import { HourBars } from "./HourBars.tsx";

const SILENT_TITLE = `${SILENT_MIN_VIEWS} or more page views in the 24 hours before, none in the last 24 hours. Check the tag.`;

// The overview holds only the last days. The day counts say if the site had a visit before them. Until the answer the
// line is empty, and with no answer it says what the overview knows.
function useWaitText({ site, isNewSite }: SiteSummary, client: FullClient | null): string {
  const [text, setText] = useState("\u00a0");
  useEffect(() => {
    if (!isNewSite || !client) return;
    let live = true;
    const tomorrow = Math.floor(Date.now() / 86400000) + 1;
    client
      .stats(site, tomorrow - 395, tomorrow)
      .then(
        (s) => s.days.length > 0,
        () => true,
      )
      .then((before) => live && setText(before ? `No visits in the last ${OVERVIEW_DAYS} days.` : "No visits yet."));
    return () => {
      live = false;
    };
  }, [site, isNewSite, client]);
  return text;
}

export function SiteRow({
  site,
  canister,
  canisterId,
  owner,
  client,
  hour,
  onHour,
}: {
  site: SiteSummary;
  canister?: string;
  canisterId: string;
  owner: boolean;
  client: FullClient | null;
  hour: number | null;
  onHour: (hour: number | null) => void;
}) {
  const [copyLabel, setCopyLabel] = useState("Copy");
  const wait = useWaitText(site, client);
  const snippet = site.isNewSite
    ? installSnippet({
        site: site.site,
        canisterId,
        trackerUrl: `${window.location.origin}/tracker.js`,
        location: window.location,
      })
    : null;
  // Only an owner can fix the tag, so only an owner sees the flag.
  const silent = owner && site.silent;
  const change = silent ? null : site.change;
  const direction = changeDirection(change);

  return (
    <li class={snippet ? "s-new" : undefined}>
      <a
        class={silent ? "s-row is-silent" : "s-row"}
        data-site-card={site.site}
        data-tracker-silent={silent ? "" : undefined}
        href={sitePath(site.site, { canister })}
        aria-label={`${site.site}, ${formatCount(site.visitors)} visitors in the last 24 hours`}
      >
        <span class="s-name">
          <b>{site.site}</b>
          {silent ? (
            <span class="flag" data-silent-flag title={SILENT_TITLE}>
              Tracker silent
            </span>
          ) : (
            site.host && <span>{site.host}</span>
          )}
        </span>
        {snippet ? (
          <span class="s-wait">
            <span>{wait}</span>
            <code>{snippet}</code>
          </span>
        ) : (
          <>
            <span
              class="s-spark"
              onPointerMove={(e) => {
                if (e.pointerType === "touch") return;
                const { left, width } = e.currentTarget.getBoundingClientRect();
                onHour(Math.max(0, Math.min(23, Math.floor((24 * (e.clientX - left)) / width))));
              }}
              onPointerLeave={() => onHour(null)}
              onPointerCancel={() => onHour(null)}
            >
              <HourBars values={site.series} hour={hour} />
            </span>
            <span class="s-cell big">{formatCount(hour === null ? site.visitors : site.series[hour])}</span>
            <span class="s-meta">
              <span class="s-cell" data-change={direction}>
                {hour === null &&
                  (silent ? (
                    "–"
                  ) : change === null ? (
                    <span title="No visitors in the 24 hours before">New</span>
                  ) : (
                    <span class="s-chip">
                      {change !== 0 && <span aria-hidden="true">{change > 0 ? "▲ " : "▼ "}</span>}
                      <span class="visually-hidden">{change > 0 ? "Up " : change < 0 ? "Down " : ""}</span>
                      {formatChange(change)}
                    </span>
                  ))}
              </span>
              <span class="s-cell">
                {hour === null && (
                  <>
                    {formatCount(site.views)}
                    <span class="s-view-unit"> page views</span>
                  </>
                )}
              </span>
            </span>
          </>
        )}
      </a>
      {snippet && (
        <button
          class="button button--sm s-copy"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(snippet);
              setCopyLabel("Copied");
            } catch {
              setCopyLabel("Retry");
            }
          }}
        >
          {copyLabel}
        </button>
      )}
    </li>
  );
}

// The rows before the numbers come. Without the IDs (null) the list has `count` rows with no name: the count of the
// last visit, else one row.
// `hosts`: the rows of an owner have a second line, the host of the site.
export function SitesLoading({ ids, hosts, count = 1 }: { ids: string[] | null; hosts: boolean; count?: number }) {
  return (
    <ul class="s-list" aria-busy="true">
      {(ids ?? Array.from({ length: count }, () => "")).map((id, i) => (
        <li class="s-row is-placeholder" data-site-placeholder={ids ? id : undefined} key={id || i}>
          <span class="s-name">
            <b>{id || "\u00a0"}</b>
            {hosts && <span>{"\u00a0"}</span>}
          </span>
          <span class="s-spark" />
          <span class="s-cell big" />
          <span class="s-meta">
            <span class="s-cell" />
            <span class="s-cell" />
          </span>
        </li>
      ))}
    </ul>
  );
}
