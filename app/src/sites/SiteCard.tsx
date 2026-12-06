import { Sparkline } from "../components/Sparkline.tsx";
import {
  type AllSummary,
  changeDirection,
  formatChange,
  formatCompact,
  formatRatio,
  type SiteSummary,
  visitorsLabel,
} from "../lib/overview.ts";
import { METRICS, sitePath } from "../lib/shared.ts";

const SILENT_TITLE = "Page views in the 24 hours before, none in the last 24 hours. Check the tracking snippet.";

function StackIcon() {
  return (
    <svg class="all-sites__icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <rect x="1.5" y="5.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" />
      <path
        d="M5.5 3.5V3A1.5 1.5 0 0 1 7 1.5h6A1.5 1.5 0 0 1 14.5 3v6A1.5 1.5 0 0 1 13 10.5h-.5"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
      />
    </svg>
  );
}

function ChangeArrow({ dir }: { dir: "up" | "down" | "flat" }) {
  if (dir === "flat") {
    return (
      <span class="change__arrow" aria-hidden="true">
        –
      </span>
    );
  }
  return (
    <svg class="change__arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
      <path
        d={dir === "up" ? "M6 10V2M2.5 5.5L6 2l3.5 3.5" : "M6 2v8M2.5 6.5L6 10l3.5-3.5"}
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function ChangeBadge({ change }: { change: number | null }) {
  const dir = changeDirection(change);
  if (dir === "new") {
    return (
      <span class="change" data-change="new">
        <span class="change__value" aria-hidden="true">
          new
        </span>
        <span class="visually-hidden">new, no data in the 24 hours before</span>
      </span>
    );
  }
  const text = formatChange(change as number);
  const spoken = dir === "flat" ? "unchanged from the 24 hours before" : `${dir} ${text} from the 24 hours before`;
  return (
    <span class="change" data-change={dir}>
      <ChangeArrow dir={dir} />
      <span class="change__value" aria-hidden="true">
        {text}
      </span>
      <span class="visually-hidden">{spoken}</span>
    </span>
  );
}

function metricLabel(id: string): string {
  const unit = METRICS.find((m) => m.id === id)?.unit ?? id;
  return unit.charAt(0).toUpperCase() + unit.slice(1);
}

export function SiteCard({ site, canister }: { site: SiteSummary; canister?: string }) {
  const silent = site.silent === true;
  return (
    <a
      class="site-card"
      data-site-card={site.site}
      href={sitePath(site.site, { canister })}
      data-tracker-silent={silent ? "" : undefined}
    >
      <span class="site-card__id">{site.site}</span>
      {silent && (
        <span class="site-card__flag" data-silent-flag title={SILENT_TITLE}>
          Tracker silent
        </span>
      )}
      <span class="site-card__spark">
        <Sparkline values={site.series} label="" />
      </span>
      <span class="site-card__stat">
        <span class="site-card__value">{formatCompact(site.visitors)}</span>
        <span class="site-card__label">{visitorsLabel(site.visitors)}</span>
      </span>
      <ChangeBadge change={site.change} />
    </a>
  );
}

export function AllSitesCard({ all }: { all: AllSummary }) {
  const rows: [string, string, number | null][] = [
    [metricLabel("visitors"), formatCompact(all.visitors.value), all.visitors.change],
    [metricLabel("sessions"), formatCompact(all.sessions.value), all.sessions.change],
    [metricLabel("views"), formatCompact(all.views.value), all.views.change],
    [metricLabel("views-per-session"), formatRatio(all.viewsPerSession.value), all.viewsPerSession.change],
  ];
  return (
    <section class="site-card all-sites" data-all-sites>
      <h2 class="all-sites__title">
        <StackIcon />
        <span>All sites</span>
      </h2>
      <span class="site-card__spark">
        <Sparkline values={all.series} label="" />
      </span>
      <dl class="all-sites__stats">
        {rows.map(([label, value, change]) => (
          <div class="all-sites__stat" key={label}>
            <dt>{label}</dt>
            <dd>
              <span class="all-sites__value">{value}</span>
              <ChangeBadge change={change} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SitesLoading({ ids }: { ids: string[] }) {
  return (
    <div class="site-grid" data-site-grid aria-busy="true">
      {ids.length >= 2 && (
        <section class="site-card all-sites is-placeholder" data-all-sites-placeholder aria-busy="true">
          <h2 class="all-sites__title">
            <StackIcon />
            <span>All sites</span>
          </h2>
          <span class="placeholder-block placeholder-block--spark" />
          <span class="placeholder-block placeholder-block--wide" />
          <span class="placeholder-block placeholder-block--wide" />
        </section>
      )}
      {ids.map((id) => (
        <div class="site-card is-placeholder" data-site-placeholder={id} aria-busy="true" key={id}>
          <span class="site-card__id">{id}</span>
          <span class="placeholder-block placeholder-block--spark" />
          <span class="placeholder-block placeholder-block--big" />
          <span class="placeholder-block placeholder-block--small" />
        </div>
      ))}
    </div>
  );
}
