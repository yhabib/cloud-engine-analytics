# Changelog

Every release is a git tag vX.Y.Z. The versions follow the version field of tracker/package.json. The newest releases come first.

## Unreleased

### Breaking

- Analytics canister: `add_viewer`, `remove_viewer` and `set_path_patterns` return `variant { ok; err: text }`, `list_viewers` returns `variant { ok: vec principal; err: text }` and `resources` returns `variant { ok: Resources; err: text }` instead of trapping, with the same texts ("not an owner", "unknown site", "invalid viewer", "invalid path pattern: <pattern>", "too many path patterns").
- Analytics canister: the Result types of `analytics.did` are named after their `ok` value (`UnitResult`, `StatsResult`, `FilteredStatsResult`, `PrincipalsResult`, `HourRowsResult`, `SiteHoursResult`, `SiteInfosResult`, `NatResult`, `RawHitDaysResult`, `RealtimeResult`, `ResourcesResult`) instead of `Result` and `Result_1` to `Result_9`.

### Added

- Dashboard app: an optional architecture manifest at `/.well-known/ic-architecture`, off by default. A build with `AGENT_MANIFEST=on` and `ANALYTICS_CANISTER_ID` writes it. To publish it is to accept the ICP MCP App Operator Terms (see "AI agents" in the README).
- Dashboard app: a command palette behind the "Jump to" button and Ctrl+K (Cmd+K on a Mac), on the sites page, the site page and the settings page. It finds sites, periods, metrics, the panels of the page and the settings sections. The keyboard shortcuts stay on `?`.
- Analytics canister: a new query `get_api_doc()` returns a markdown guide to the API for an AI agent (day and hour numbers, read-only queries, filters, limits). Each caller can call it. It is a constant text.
- Sites page: a signed-in user who is not an owner sees the line "You are signed in as a viewer. Owners see all sites.", with the principal, a Copy button and a link to Settings.
- Dashboard app: the filter menu and address support "is not" (`!`), "contains" (`~`) and the Entry page dimension (`f.entryPage`), and filter chips show the condition.
- Analytics canister: `Filter` takes an optional `op` (is, is not, contains) and there is a new filter dimension `entryPage`; callers that do not send `op` are unchanged.
- Dashboard app: a filter chip opens the filter menu on its own dimension, so a value can be changed without removing the chip first.
- Dashboard app: a sticky control bar under the sentence with the period as buttons, the live count and the comparison switch. The keys 1 to 6 pick the metric.
- Dashboard app: a quiet top bar with a "Jump to" button (opens the keyboard shortcuts for now) and an account menu that holds the principal, the nav links on small screens and Sign out.
- Site page: the Countries panel uses the countries from the IP when the range has them (else the time zones) and filters by `country`.
- Dashboard app: the site chart draws thin bars (24 px at most), shows the previous period as a paired bar in the same slot, shades the bucket that is still filling ("Today so far"), draws Realtime as bars, and has a legend line under the axis. The bars grow only after a period change by pointer.
- Analytics canister: takes the country of each page view from the `X-Country-Code` header of the gateway and stores only the country.
- Site page: a Funnels panel shows the visitors, percent of step 1 and drop-off of each step of a funnel, and its conversion rate.
- Settings: a Funnels section to add, reorder the steps of and remove the funnels of a site.
- Analytics canister: it stores funnels (`set_funnels`, `list_funnels`) and the query `funnel` returns the visitors that reach each step over the last 90 days.
- Revenue on goals: `cea.track(name, { revenue: { amount, currency } })` sends `a` and `q` on custom event beacons, the analytics canister stores them in version-3 raw-hit blocks (90 days) and returns `revenue` and `revenueCount` from `conversions`, and the Goals panel shows total and average revenue for goals with a currency.
- Site page: select an event in the Events panel to see its properties in tabs, and click a value to filter the page by it (`f.prop.<name>`).
- Analytics canister: `filtered_stats` takes the optional last argument `recut` that groups the raw hits of the last 90 days by the days of the current zone of the site; old callers are unchanged.
- Landing page: a section "Where a page view goes" compares the product with hosted and self-hosted analytics in three routes and a table; it replaces the sections "For teams with apps on a cloud engine." and the one that named two other products.
- Landing page: a "0" section lists what the product does not have, and a receipt shows the values that the visitor's own browser sends with a page view; it replaces the section "What the script takes from a visitor.".
- Dashboard app: a range that starts before the `since` day of the zone but inside the last 90 days reads `filtered_stats` with `recut`, so those days show in the new zone and the line "Days before <date> are in UTC." is hidden.
- Dashboard app: the site page has a Goals panel with the visitors, conversions and conversion rate of each goal, and the goal filter (`f.goal`).
- Dashboard app: the settings have a Goals section to add and remove the goals of a site.
- Dashboard app: the Pages panel has an Engagement tab with time on page and scroll depth per page for sites that send the engagement beacon.
- Landing: the hero shows a live dashboard panel with a range switch (7 or 30 days), five metric tiles, daily bars that read a day on hover or with the arrow keys, and the bar of today.
- Analytics canister: the engagement beacon (`n=engagement` with `p`, `e`, `d` and `i`) stores time on page and scroll depth per site, UTC day and path, and `stats` returns them in the new `engagement` list; the tracker does not send it yet. See Beacons in the README.
- Install: `scripts/install.sh --engine <name>` deploys to an engine by name.
- Dashboard app: owners see a low-memory banner on each page when the memory used reaches 80 % of the limit or the guard is on, and the settings have a Canister section with the memory used, the limit and the backend version.
- Analytics canister: `resources` also returns `memoryLimitBytes` (3 GiB) and `lowMemory`, both `opt`, and `canister.yaml` sets `wasm_memory_limit: 3gib` and `wasm_memory_threshold: 256mib`. See Memory in the README.
- Analytics canister: while the heap plus 256 MiB reaches the memory limit, beacons get HTTP 503 ("service unavailable") and are not stored, so owners can still delete data; the `lowmemory` hook writes a log line.

- Analytics canister and settings: owners set an IANA time zone per site with `set_site_time_zone` or in the settings, and `site_time_zone` reads it; no count changes yet.
- Analytics canister: the query `conversions(site, from, to, filters)` gives the conversions and visitors of each goal of a site, and `filtered_stats` takes the new `goal` filter dimension.
- Analytics canister: goals per site, set by owners with `set_goals` and read with `list_goals` (at most 20 goals; an `#event` or `#path` match, and an optional currency).
- Landing page: a clear title and description, Open Graph and Twitter card tags, and a 1200 x 630 social preview picture (og.png); the URL tags are left out when the build has no LANDING_CANISTER_ID.
- Dashboard app: the Pages panel has an Entry pages tab: the pages where sessions start, by entries.
- Analytics canister: `stats` and `filtered_stats` return daily session duration sums in `durations`.
- Dashboard app: the site page has a sixth tile, Visit duration, that shows the average duration per session and can be selected for daily and monthly charts.
- Landing page: the receipt prints its lines one after the other when it scrolls into view; the motion is off with reduced motion and without JavaScript.
- Releases: each release carries cloud-engine-analytics.icp, a ready-to-deploy bundle (icp project bundle); install it by drag and drop in the engine console ("Upload a bundle") or with only the icp CLI. It holds icp_appmanifest.yaml (the app name and the main canister for the console) and is listed in SHA256SUMS.
- Dashboard app: the `add_owner` command that the app shows uses `-n ic` with the canister ID, so it works in any folder (also after an install by upload).
- Dashboard app: a click on a row of Pages, Sources, Countries, Languages, Devices or Events filters the site page with `filtered_stats` (raw hits of the last 90 days); the filters are kept in the address as `f.<dimension>` parameters and shown as chips above the metric tiles.
- Analytics canister: stores one small row for each accepted page view and custom event of the last 90 days (at most 500000 for each site and day), with no visitor hash, IP or User-Agent, and the owner-only query `raw_hit_days(site)`; `delete_site_data` and `remove_site` delete the rows.
- Analytics canister: the query `filtered_stats(site, from, to, filters)` counts the raw rows of the last 90 days that match up to 12 filters (the 11 dimensions and `event`), and returns the total, days, hours, the dimension lists, events, pages and exit pages, with `firstDay` and `partial`; it gives "range too large for a filter" above `Hits.maxScanRows` (100000) rows.
- Analytics canister: the public query `version()` returns the release version, the `version` of `tracker/package.json`, generated into `canister/src/Version.mo` by `scripts/canister-version.sh` (CI fails while it is stale).
- Dashboard app: the footer shows the app version and the backend version.
- Analytics canister: `system func inspect` rejects the admin update calls with "not an owner" before they run when the caller is neither an owner nor a controller.
- Dashboard app: sends a Content-Security-Policy, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- Releases: `scripts/release.sh --live vX.Y.Z` checks that the live backend reports the version of the tag.
- Dashboard app: a Share button in the control row of the site page. "Copy link" copies the address of the view. "Copy summary" copies one sentence, for example "landing had 1,773 visitors in the last 30 days. Up 40% on the 30 days before." "Copy picture" and "Download picture" give a PNG of 1200 x 630 with the sentence, the six numbers and the bars, in the theme of the page. The browser makes the picture, and nothing is sent. The menu says if the site is public or private.
- Dashboard app: a Channels tab, the first tab of Sources. It groups the referrers into Direct, Search, Social, AI assistants, Email and Referral, and a click on a channel filters the page to its hosts. The Referrers tab shows a readable name for a known host ("X" for t.co, "Hacker News" for news.ycombinator.com), with the host in the title. The visitors of a channel are a sum over its hosts, so a visitor who came from two hosts counts twice.

### Changed

- Dashboard app: a reload, or a way back to a page in the same tab, shows a loading frame with the size and the tabs of the last report, so nothing moves when the data arrives. For this the app keeps the shape of the last view (panel heights, row counts, tab names, the count of sites) in `sessionStorage`. It keeps no number of a report, and sign-out removes it.
- Site page: the Locations panel has no note on the source of the countries. The line "Countries are known for X of Y visitors." stays. The landing page says that the country comes from the IP address at the gateway and that the IP address is not stored.
- Dashboard app: a visual polish round. The line of the period before is dashed, a change shows as a small tinted chip, the selected tile has a soft tint, the panels have a quiet shadow, the chart has a dashed grid and a halo on the hover point, and the dark theme has bluer bars. A focused field has an ink ring (red means only an error), and a switch that is on is ink.
- Landing page: the dashboard section shows the numbers with their change in place of the sentence that the dashboard no longer has. Its title is "One page. Each number that you need.".
- Site page: the Back button of the browser undoes the last change of period, comparison or filter. Before, Back left the dashboard. A change of metric or chart view adds no step.
- Site page: each panel keeps its place and its height when the range, the metric, the comparison, the chart view, a tab or the site changes. The old data stays and dims after a short delay. The page keeps the room of the scroll bar.
- Site page: Realtime, a filter, the chart by hour and a site with no data load with no movement. A message state (unknown site, private site, error) fades in at its place.
- Settings: the page loads with no movement. The footer waits for the sections, and the row of a site keeps its shape while its time zone loads.
- Site page: a panel has the height of the list that it shows, with room for 3 rows at least. After that it only grows: a shorter list or tab keeps the room, and a longer list or the map makes it grow one time.
- Site page: a change of range or comparison shows the new choice in the controls at once, and the overview dims with the lists until the new data arrives.
- Site page: if a load fails after the first one, the last good report stays on screen. A message offers Retry, and the text of the error is behind "Details". The controls mark the range of the data that is on screen.
- Speed: the code of the world map loads only when the Map tab opens or gets the pointer. The sites page gets the start code of the site page while the browser is idle.
- Accessibility: each page starts with a "Skip to content" link. The chart has a name for a screen reader. The sites page has the title "Sites". With reduced motion no animation runs.
- Sites page: the page does not move while it loads. The list starts with one row, then each site has a row of its final height, and the "Add site" button, the "Add a site" row and the Engine panel keep their room. The note for a viewer is under the list.
- Dashboard app: the site page does not move while it loads. The fonts load with the page, the header and the control row keep the room of the account and of the live count, and the chart panel has its final height from the first paint. The low memory warning and the page messages lie over the page at the bottom.
- Dashboard app: the chart is a line in the data colour with an area that fades out, a dotted segment to the bucket that still fills, a thin line for the compared period, a vertical guide with a dot under the pointer, a gutter for the scale labels and a zero line. The days and the months before the first stored day of the site are a gap with the quiet label "No data before <date>". If the data fills less than half of the range, the chart starts at the first stored day and a quiet note above it says "Data since <date>". A range of months with data in one month only shows that month by day. One point sits in the middle, above its label. Realtime and the hours of a day use the same line. The chart is 280 px high (200 px under 900 px).
- Dashboard app: an error, a notice and a setup state show as one centred block with the frame of a panel. On the sites page, a site with no data shows its whole snippet.
- Settings: the page has the shape of the dashboard. The gradient head is gone, each section is a panel, and under 1100 px each site is a block in place of a wide table.
- Site page: the overview panel has a switch "Over time" and "By hour". "By hour" shows the visitors of the last 7 days as a grid of days and hours in the zone of the site (`view=hours`). The switch is hidden in Realtime. With a filter, "By hour" is off.
- Site page: a period before with no data draws no line and has no legend entry. On a phone, 12 months show each third month name, and the foot of the overview panel is two lines.
- Dashboard app: the tiles and the chart are one panel. Each tile shows the change against the compared period, and the value before moved to the tooltip. When that period has no data, the tiles show no change and the foot says "No data in the period before." one time. The foot of the panel gives the change in words, the best day and the legend. The notes on visitors, visit duration and time zones are behind an info button.
- Dashboard app: the site page starts with one control row and then the numbers. The large sentence, its metric menu (key C) and the gradient are gone. The periods read Today, Yesterday, 7 days, 30 days, This month, 12 months and Custom. The live count reads "N online", sits beside Filter, opens Realtime and shows as pressed there. Under 900 px the period is one menu button.
- Sites page: the list of sites is one panel with a short title, a summary line with the change, hour bars in the data colour and, for an owner with three sites or fewer, an "Add a site" row. The sentence at the top is gone.
- Landing page: shorter copy. The Cost section and the hero and end-band command chips are gone, the table has 6 rows with this product first, the limits are one list, the FAQ has 4 questions, and the install Copy buttons copy the visible lines.
- Landing page: section headings are smaller (64 px at most) and have 20 px of space under the eyebrow, the Install heading spans the full width above the steps, and the terminal has an edge in the dark theme.
- Landing page: the "Install it" button sits under the hero text, the curl command breaks after `-fsSLO`, the compare heading breaks after "away." and the number chips do not split.
- Landing page and dashboard app: a visitor with no saved theme gets the system theme (light or dark) on the first paint instead of light. From System, the first click on the theme button shows the other theme.
- Dashboard app: fields, buttons, cards, tables, menus and dialogs use the warm paper and ink colours of the dashboard in both themes instead of cool greys, the small grey text is darker, and each button gets smaller for a moment when you press it.
- Dashboard app: the page uses one agent for each identity, so it fetches the subnet node keys one time instead of three times, and it keeps the keys for 24 hours instead of 5 minutes.
- Dashboard app: the switch row under the site chart centers its switches and notes on one line, and the Previous period switch is named "Compare with previous period".
- Landing page: visit duration, entry pages and the filter by a click on a row show as "Yes" in the comparison table and are no longer marked as coming; the feature grid names entry pages.
- Landing page: the cost section says there is no plan, no fee for each event and no cycles to top up, instead of a cycle cost for each page view; the limits section has the eyebrow "Honest limits"; a new section "Before you install." answers six questions.
- Landing: the install section shows the release bundle install: one download and one `icp deploy`, with only the icp CLI; the tool list, the git clone and the add_owner command are gone from the page.
- Landing: the "What you can read" lists are replaced by a dashboard grid of seven cells, each with a small piece of the interface.
- Dashboard app: the site page shows its days, hours, today, custom range and notes in the time zone of the site, says which days are UTC days, and the hour labels no longer follow the browser zone (the choice "your time zone" is gone; `tz=utc` still gives UTC hours).
- Analytics canister: days, salts and session state are cut at the local midnight of the zone of each site instead of 00:00 UTC (a site without a zone stays in UTC), and `site_time_zone` returns `since`, the first day cut in the current zone.
- Docs: README.md and the docs page make the release bundle the main install and upgrade path (icp CLI only), with the source build as the second path.
- Tracker: `tracker.js` and `tracker.auto.js` are about 147 B and 137 B smaller gzipped, with no change in behaviour.
- Docs: README.md and the docs say that on a cloud engine page views and storage cost no cycles and the canisters hold 0 cycles; the cycle figure is kept only for a normal application subnet.
- Dashboard app: the Canister box shows `Included in your engine` for Cycles when the balance is 0.
- Install: `scripts/install.sh` no longer sets a freezing threshold, so that step cannot fail the install.
- The landing page has new navigation, a hero that explains where data stays, and a dark closing section with installation and live dashboard links.
- Site page: between 900 and 1100 px the period is one menu button, so the control bar stays on one row. A menu at the right of the page opens into the page, each menu has a thin border, and the "All rows" dialog uses the look of the panel rows.
- Dashboard app: the Visit duration tile, chart labels and headline pad the seconds and minutes to two digits (2m 05s, 1h 03m).
- Dashboard app: on a touch screen each small button, tab, link and switch has a hit area of 40 px or more, with the same look. A signed-out visitor has no "Settings" link in the header, and on a phone the theme button moves into the menu, so the site name has room.
- Settings: the forms "Add a site", "Add a goal" and "Add a funnel" are behind their buttons and open in place, so the page is shorter. The `#add-site` address still opens the form of a site.
- Site page: the help names the periods as the control bar does ("7 days", "This month") and says "Read one point". A touch screen shows no key hints in the menus. The details dialog says "Share" and its search field has an ink focus frame. The filter menu has 16 px check boxes, and on a phone the row of kinds fades at the right edge.

### Fixed

- Analytics canister: the midnight reset of a site (also `delete_site_data` and `remove_site`) no longer builds the session maps of all sites again. For the session state of 20000 visitors of one day, `canister/bench/site-reset.bench.mo` measured about 20 billion instructions before and about 1.2 billion after.
- Dashboard app: the `Content-Security-Policy` allows `https://icp-api.io`. The sign-in client calls Internet Identity through that host, so without it a signed-in owner showed as signed out.
- Dashboard app: it sends its `Content-Security-Policy`, `X-Content-Type-Options` and `Referrer-Policy` again, from `app/public/_headers`; the `@dfinity/static-site` recipe does not read `.ic-assets.json5`. The browser caches the hashed files in `/assets/` for a year and the fonts of the app and the landing page for a week, so a page load no longer revalidates them.
- Dashboard app: the tiles keep the totals of the period and their changes while the pointer reads a day in the chart. The tip carries the day.
- Site page: the legend of the chart starts with the main line. Realtime says "Today (UTC)" one time, and its tiles have no empty line for a change.

## 0.1.0

The first tagged release.

### Added

- Analytics canister: receives page view and custom event beacons with `POST /e?site=<id>`, checked against the allowed origins of the site, with rate limits per visitor and per site.
- Analytics canister: stores daily aggregates per site for 13 months, by path, referrer, UTM source, UTM medium, UTM campaign, `ref`, device class, browser, OS, language and time zone, with bounces. It never stores single hits or IPs.
- Analytics canister: keeps monthly rollups, hourly totals of the last 8 days, per-minute totals of the last 30 minutes, and live visitor counts of the last 5 minutes.
- Analytics canister: offers `stats` (including `utmMediums`, `utmCampaigns` and `refs`), `hourly`, `realtime`, `live` and `overview`, the last one returning the hourly totals of all readable sites in one call.
- Analytics canister: manages sites, owners and public sites with `add_site`, `list_sites`, `remove_site`, `set_site_public`, `list_public_sites`, `add_owner`, `remove_owner`, `set_owners` and `delete_site_data`.
- Analytics canister: adds a read-only viewer role per site (`add_viewer`, `remove_viewer`, `list_viewers`, cleared by `remove_site`, stored in a stable var); viewers sign in with Internet Identity to read their sites at `/site/?id=<site-id>` via `stats`, `hourly`, `live`, `realtime` and `overview`, and owners manage them in the Viewers section of `/settings/`.
- Dashboard app: `/` shows a grid of site cards with the visitors of the last 24 hours, a sparkline and the change, loaded with one `overview` call; `/site/?id=<site-id>` shows one site with ranges (realtime, today, yesterday, 7d, 30d, mtd, 12m) and metrics (visitors, views, sessions, views per session, bounce rate); `/settings/` manages sites, allowed origins, public sites, stored data, owners and viewers. `/sites/` redirects and keeps query parameters, and unknown paths show the app's own 404 page.
- Dashboard app: owners and viewers sign in with Internet Identity; public sites open without signing in.
- Dashboard app: each metric tile shows its change against the previous period (lower is better for the bounce rate), a Previous period switch draws the previous period as a faint line on the chart, and the change sentence compares equal periods (complete hours of today vs. yesterday, same days of month to date vs. previous month); no change, sentence or line is shown in Realtime or when the previous period is not fully stored.
- Dashboard app: owners can add dated notes to a site, shown as markers on the chart with a link to the 7 days before and after (stored in the browser only, not shared with other devices or viewers).
- Tracker: `tracker.js` sends a beacon on page load, route change and hash route change (`/#/about` is recorded as `/about`; disable with `data-hash-routes="false"` or `hashRoutes: false`), sets no cookies and writes no browser storage (it only reads `localStorage.cea_ignore`), sets a plain `window.cea`, sends calls queued by the stub, and offers `cea.track(name)` for custom events.
- Tracker: site owners can opt in to outbound link and file download events with `tracker.auto.js` or the npm package's `autoEvents` option.
- Tracker: site owners can exclude their own visits with `localStorage.cea_ignore = "true"` (logs one console line) and test on localhost with `data-allow-localhost="true"` or `allowLocalhost: true` in `init`; `file://` pages still send nothing.
- Tracker npm package: `cloud-engine-analytics` is built from `tracker/` as an ES module with only the public type declarations, a README, the LICENSE, package metadata and `sideEffects: false`, without declaring `engines` (the Node.js 24 requirement lives at the repository root).
- Landing page and docs: the landing page presents the project and tracks itself with the site ID `landing`; links to other sites (Open Cloud, icp-board, GitHub, the live dashboard) open in a new tab.
- Install: `scripts/install.sh <subnet-id>` checks the tools, deploys both canisters to the subnet and prints the dashboard URL and the next step.
- Releases: attach the analytics and app WASM files with their SHA-256 hashes.

### Changed

- Breaking: Analytics canister: `get_owners`, `set_owners`, `add_owner`, `remove_owner`, `add_site`, `list_sites`, `remove_site`, `set_site_public`, `delete_site_data`, `stats`, `hourly`, `overview`, `realtime` and `live` return `variant { ok: ...; err: text }` (`variant { ok; err: text }` for the ones that returned nothing) instead of trapping. The `err` text is the text of the old trap. The dashboard is updated; other callers of the Candid API must read `ok` and `err`.
- Analytics canister: direct calls to `http_request_update` that cannot be a valid beacon (not an event post, unknown site or origin, body over 2048 bytes, no `x-real-ip`, or the site's per-minute window full) are rejected before execution by `system func inspect`, so they cost no cycles; a beacon refused because the site window is full is no longer counted in `rejected` (the per-visitor 429 still is).
- Analytics canister: drops 8 empty legacy stable vars and makes its two rate limits non-stable, with no change to stored data.
- Analytics canister: Candid argument names of `stats` (`site`, `from`, `to`) and `delete_site_data` (`site`) no longer have a leading underscore (not part of the Candid type, so clients need no change).
- Tracker: sends each beacon with a CORS `fetch` (keepalive, no credentials) with `sendBeacon` as the fallback, and the analytics canister adds `Access-Control-Allow-Origin: *` to every HTTP response, so sites with a strict `Referrer-Policy` keep their page views.
- Dashboard app: the Realtime headline reads "<site> has N visitors right now." with the live count, the metric tiles and lists are labeled "Today (UTC)" and refresh with the chart, the chart is titled "Page views per minute, last 30 minutes", the tiles cannot be selected in Realtime, and the live line sits below the headline (hidden in Realtime).
- Dashboard app: the site page loads the world map after the rest of the page, starting with about 41 kB less JavaScript.
- Dashboard app: a site waiting for its first data polls only the last two days, pauses while the tab is hidden and slows to once a minute after 5 minutes.
- Dashboard app: the keys `1`, `2` and `3` no longer pick a range on the site page; use `W`, `T` and `L` for Last 7 days, Last 30 days and Last 12 months.

### Fixed

- Analytics canister: `stats`, `hourly` and `overview` clamp the range to the stored days, so a huge `to` no longer traps.
- Dashboard app: a range key pressed before the site list loads no longer leaves the site menu empty.
- Tracker: starts once per site ID and canister URL, waits for a prerendered page to be shown, counts a restore from the back/forward cache, and no longer counts `replaceState` as a page view.
