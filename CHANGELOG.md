# Changelog

Every release is a git tag vX.Y.Z. The versions follow the version field of tracker/package.json. The newest releases come first.

## Unreleased

- Tracker: site owners can opt in to outbound link and file download events with `tracker.auto.js` or the npm package's `autoEvents` option.

- Dashboard app: the site page loads the world map after the rest of the page, so the page starts with about 41 kB less JavaScript.
- Tracker: a site owner can keep their own visits out with `localStorage.cea_ignore = "true"` (the tracker only reads the flag and logs one console line), and can test on localhost with `data-allow-localhost="true"` or `allowLocalhost: true` in `init`; `file://` pages still send nothing.
- Dashboard app: a site that waits for its first data polls only the last two days, pauses while the tab is hidden and slows to once a minute after 5 minutes; Realtime refreshes the Today (UTC) tiles and lists with the chart; a range key pressed before the site list loads no longer leaves the site menu empty.
- Landing page and docs: links to other sites (Open Cloud, icp-board, GitHub, the live dashboard) open in a new tab.
- Tracker: sends each beacon with a CORS `fetch` (keepalive, no credentials), so sites with a strict Referrer-Policy keep their page views; `sendBeacon` is the second path.
- Analytics canister: drops 8 empty legacy stable vars and makes its two rate limits non-stable, with no change to stored data.
- Analytics canister: every HTTP response carries `Access-Control-Allow-Origin: *`, so the tracker can send its beacon with a CORS fetch.
- Dashboard app: each metric tile shows its change against the previous period (lower is better for the bounce rate), and a Previous period switch draws the previous period as a faint line on the chart. No change and no line in Realtime or when the previous period is not fully stored.
- Tracker npm package: `cloud-engine-analytics` now ships a README, the LICENSE, only the public type declarations, package metadata and `sideEffects: false`, and no longer declares `engines` (the Node.js 24 requirement moved to the repository root).
- Tracker: sets a plain `window.cea`, sends calls queued by the stub, starts once per site ID and canister URL, waits for a prerendered page to be shown, counts a restore from the back/forward cache, and no longer counts `replaceState` as a page view.
- Dashboard app: the change sentence compares equal periods. Today compares the complete hours with the same hours of yesterday; Month to date compares with the same days of the previous month; no sentence is shown when the previous period is older than the stored days.
- Analytics canister: direct calls to `http_request_update` that cannot be a valid beacon (not an event post, unknown site or origin, body over 2048 bytes, no `x-real-ip`, or the site's per-minute window full) are now rejected before execution by `system func inspect`, so they cost no cycles; a beacon refused because the site window is full is therefore no longer counted in `rejected` (the per-visitor 429 still is). `stats`, `hourly` and `overview` clamp the range to the stored days, so a huge `to` no longer traps.
- Dashboard app: the keys 1, 2 and 3 no longer pick a range on the site page; use W, T and L for Last 7 days, Last 30 days and Last 12 months.
- Dashboard app: the Realtime headline reads "<site> has N visitors right now." with the live count; the metric tiles and lists in Realtime are labeled "Today (UTC)", the chart is titled "Page views per minute, last 30 minutes", the tiles cannot be selected in Realtime, and the live line sits below the headline (hidden in Realtime).
- Dashboard app: owners can add dated notes to a site. They show as markers on the chart, each with a link to the 7 days before and after. Notes are stored in the browser only and are not shared with other devices or viewers.
- Analytics canister: `stats` returns `utmMediums`, `utmCampaigns` and `refs`, counted from the utm_medium, utm_campaign and ref the tracker sends. Days recorded before this change have none.
- Dashboard app: `/sites/<site-id>` opens that site's page and keeps the other query parameters. `/sites` opens the grid. The app canister shows its own page for unknown paths.
- The tracker sends a page view on a hash route change (`/#/about` is recorded as `/about`). Turn it off with `data-hash-routes="false"` or `hashRoutes: false` in the package.
- `scripts/install.sh <subnet-id>` checks the tools, deploys both canisters to the subnet and prints the dashboard URL and the next step.
- Analytics canister: a read-only viewer role per site. An owner adds a principal with `add_viewer(site, p)`, removes it with `remove_viewer(site, p)` and lists them with `list_viewers(site)`. A viewer can read that site with `stats`, `hourly`, `live`, `realtime` and `overview`, and can change nothing. `remove_site` removes the viewers of the site. The viewers are kept in a new stable var; upgrades keep them and existing data is unchanged.
- Dashboard app: the routes are `/`, `/site/?id=<site-id>` and `/settings/`, because `/sites` and `/sites/<id>` answered 404 on the asset canister. `/sites/` redirects.
- Dashboard app: a viewer opens `/site/?id=<site-id>` after signing in. `/settings/` has a Viewers section to see, add and remove the viewers of a site.
- The Candid of the analytics canister names the arguments of `stats` (`site`, `from`, `to`) and `delete_site_data` (`site`) without a leading underscore. Candid argument names are not part of the type, so clients need no change.

### Breaking

- Analytics canister: `get_owners`, `set_owners`, `add_owner`, `remove_owner`, `add_site`, `list_sites`, `remove_site`, `set_site_public`, `delete_site_data`, `stats`, `hourly`, `overview`, `realtime` and `live` return `variant { ok: ...; err: text }` (`variant { ok; err: text }` for the ones that returned nothing) instead of trapping. The `err` text is the text of the old trap. The dashboard is updated; other callers of the Candid API must read `ok` and `err`.

## 0.1.0

The first tagged release.

### Analytics canister

- Receives page view and custom event beacons with `POST /e?site=<id>`, checked against the allowed origins of the site, with rate limits per visitor and per site.
- Stores daily aggregates per site for 13 months, by path, referrer, UTM source, device class, browser, OS, language and time zone, with bounces. It never stores single hits or IPs.
- Keeps monthly rollups, and hourly totals of the last 8 days.
- Keeps per-minute totals of the last 30 minutes and counts live visitors of the last 5 minutes.
- Offers `stats`, `hourly`, `realtime`, `live` and `overview`, the last one returning the hourly totals of all readable sites in one call.
- Manages sites, owners and public sites: `add_site`, `list_sites`, `remove_site`, `set_site_public`, `list_public_sites`, `add_owner`, `remove_owner`, `set_owners` and `delete_site_data`.

### Dashboard app

- `/sites` shows a grid of site cards with the visitors of the last 24 hours, a sparkline and the change, loaded with one `overview` call.
- `/sites/<site-id>` shows one site with ranges (realtime, today, yesterday, 7d, 30d, mtd, 12m) and metrics (visitors, views, sessions, views per session, bounce rate).
- `/settings` manages sites, allowed origins, public sites, stored data and owners.
- Owners sign in with Internet Identity. Public sites open without signing in.

### Tracker

- The tracker script `tracker.js` sends a beacon on page load and on each route change, with no cookies and no storage, and offers `cea.track(name)` for custom events.
- The npm package `cloud-engine-analytics` is built from `tracker/` (ES module with type declarations).

### Landing page

- The landing page presents the project and tracks itself with the site ID `landing`.

### Releases

- Releases attach the analytics and app WASM files with their SHA-256 hashes.
