// @ts-check
// HTML of the sites dashboard: header row, site cards, All sites card and loading placeholders.
// Pure functions that return Html; no DOM.
import { html, raw } from "@cloud-engine-analytics/shared/ui/html.js";
import { METRICS } from "@cloud-engine-analytics/shared/metrics.js";
import { sitePath } from "@cloud-engine-analytics/shared/routes.js";
import { renderSparkline } from "./sparkline.js";
import {
  SORTS,
  DEFAULT_SORT,
  changeDirection,
  formatChange,
  formatCompact,
  formatRatio,
  visitorsLabel,
} from "./overview.js";

/** @typedef {import("./overview.js").SiteSummary} SiteSummary */
/** @typedef {import("./overview.js").AllSummary} AllSummary */
/** @typedef {{ canister?: string, range?: string, from?: string, to?: string, metric?: string, tz?: string }} Link */

/** @param {string | null | undefined} canister */
export function addSiteHref(canister) {
  return canister ? `/settings?canister=${encodeURIComponent(canister)}#add-site` : "/settings#add-site";
}

const CHEVRON = raw(
  '<svg class="sites-head__chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
);

const STACK_ICON = raw(
  '<svg class="all-sites__icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><rect x="1.5" y="5.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 3.5V3A1.5 1.5 0 0 1 7 1.5h6A1.5 1.5 0 0 1 14.5 3v6A1.5 1.5 0 0 1 13 10.5h-.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
);

const ARROWS = {
  up: raw(
    '<svg class="change__arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M6 10V2M2.5 5.5L6 2l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ),
  down: raw(
    '<svg class="change__arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M6 2v8M2.5 6.5L6 10l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ),
  flat: raw('<span class="change__arrow" aria-hidden="true">–</span>'),
};

/** @param {number | null} change */
function renderChange(change) {
  const dir = changeDirection(change);
  if (dir === "new") {
    return html`<span class="change" data-change="new"><span class="change__value" aria-hidden="true">new</span><span class="visually-hidden">new, no data in the 24 hours before</span></span>`;
  }
  const text = formatChange(/** @type {number} */ (change)); // not null here: "new" returned above
  const spoken = dir === "flat" ? "unchanged from the 24 hours before" : `${dir} ${text} from the 24 hours before`;
  return html`<span class="change" data-change="${dir}">${ARROWS[dir]}<span class="change__value" aria-hidden="true">${text}</span><span class="visually-hidden">${spoken}</span></span>`;
}

/**
 * @param {{ query?: string, sort?: string, owner?: boolean, canister?: string, single?: boolean }} [options]
 */
export function renderSitesHeader({ query = "", sort = DEFAULT_SORT, owner = false, canister, single = false } = {}) {
  const current = SORTS.find((s) => s.id === sort) || SORTS.find((s) => s.id === DEFAULT_SORT) || SORTS[0];
  const action = owner
    ? html`<a class="button button--primary" data-add-site href="${addSiteHref(canister)}">Add site</a>`
    : html`<button type="button" class="button button--primary" data-action="sign-in">Sign in</button>`;
  const tools = single
    ? html``
    : html`<label class="sites-head__label" for="site-search">Search sites</label><input type="search" id="site-search" class="input sites-head__search" data-site-search placeholder="Press / to search" value="${query}"><button type="button" class="button sites-head__sort" data-site-sort aria-haspopup="menu" aria-expanded="false"><span>${current.label}</span>${CHEVRON}</button>`;
  return html`<div class="sites-head" data-sites-head>${tools}${action}</div>`;
}

const SILENT_TITLE = "Page views in the 24 hours before, none in the last 24 hours. Check the tracking snippet.";

/**
 * @param {SiteSummary} s
 * @param {Link | null | undefined} link
 */
function renderSiteCard(s, link) {
  const silent = s.silent === true;
  return html`<a class="site-card" data-site-card="${s.site}" href="${sitePath(s.site, link || {})}"${silent ? raw(" data-tracker-silent") : ""}><span class="site-card__id">${s.site}</span>${silent ? html`<span class="site-card__flag" data-silent-flag title="${SILENT_TITLE}">Tracker silent</span>` : ""}<span class="site-card__spark">${renderSparkline(s.series)}</span><span class="site-card__stat"><span class="site-card__value">${formatCompact(s.visitors)}</span><span class="site-card__label">${visitorsLabel(s.visitors)}</span></span>${renderChange(s.change)}</a>`;
}

/** @param {string} id */
function metricLabel(id) {
  const unit = /** @type {{ unit: string }} */ (METRICS.find((m) => m.id === id)).unit;
  return unit.charAt(0).toUpperCase() + unit.slice(1);
}

/** @param {AllSummary} all */
function renderAllSites(all) {
  /** @type {[string, string, number | null][]} */
  const rows = [
    [metricLabel("visitors"), formatCompact(all.visitors.value), all.visitors.change],
    [metricLabel("sessions"), formatCompact(all.sessions.value), all.sessions.change],
    [metricLabel("views"), formatCompact(all.views.value), all.views.change],
    [metricLabel("views-per-session"), formatRatio(all.viewsPerSession.value), all.viewsPerSession.change],
  ];
  return html`<section class="site-card all-sites" data-all-sites><h2 class="all-sites__title">${STACK_ICON}<span>All sites</span></h2><span class="site-card__spark">${renderSparkline(all.series)}</span><dl class="all-sites__stats">${rows.map(([label, value, change]) => html`<div class="all-sites__stat"><dt>${label}</dt><dd><span class="all-sites__value">${value}</span>${renderChange(change)}</dd></div>`)}</dl></section>`;
}

/**
 * @param {{ sites?: SiteSummary[], all?: AllSummary | null, query?: string, link?: Link }} [options]
 */
export function renderSiteGrid({ sites = [], all = null, query = "", link = {} } = {}) {
  const none = sites.length === 0 && String(query ?? "").trim() !== "";
  return html`<div class="site-grid" data-site-grid>${all ? renderAllSites(all) : ""}${sites.map((s) => renderSiteCard(s, link))}${none ? html`<p class="site-grid__none" data-site-none>No site matches your search.</p>` : ""}</div>`;
}

/** @param {{ ids?: string[] }} [options] */
export function renderSitesLoading({ ids = [] } = {}) {
  const block = (/** @type {string} */ cls) => html`<span class="placeholder-block ${cls}"></span>`;
  const allBlock =
    ids.length >= 2
      ? html`<section class="site-card all-sites is-placeholder" data-all-sites-placeholder aria-busy="true"><h2 class="all-sites__title">${STACK_ICON}<span>All sites</span></h2>${block("placeholder-block--spark")}${block("placeholder-block--wide")}${block("placeholder-block--wide")}</section>`
      : "";
  return html`<div class="site-grid" data-site-grid aria-busy="true">${allBlock}${ids.map((id) => html`<div class="site-card is-placeholder" data-site-placeholder="${id}" aria-busy="true"><span class="site-card__id">${id}</span>${block("placeholder-block--spark")}${block("placeholder-block--big")}${block("placeholder-block--small")}</div>`)}</div>`;
}
