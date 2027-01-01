# Changelog

Every release is a git tag vX.Y.Z. The versions follow the version field of tracker/package.json. The newest releases come first.

## Unreleased

- The landing page and the docs say more exactly who sees a request: the HTTP gateway and the nodes of your engine see the IP address, and no analytics company gets the data. The receipt lists each field that the canister keeps, for 90 days. The footer says that the script sets no cookie, and that this is a personal project.
- The install guide has a checksum step before the deploy. The upgrade guide has the steps in the right order, removes the old dashboard files, and has its own list for an app that you installed by upload.
- Settings names what a public site shows to anyone with the link: the stats, goals, funnels, event properties and revenue.
- The docs link of the dashboard opens `/docs/`, not `/docs/index.html`. On a phone, the compare table of the landing page shows that it scrolls sideways. The browser keeps the `/ui/*.js` files of the landing page for one day.
- The dashboard and the landing page use the font Inter (SIL Open Font License) in place of Switzer.
- The dashboard is easier to read on a phone: the names of the goals, the compare button, the dates under the chart and the line of Realtime are complete. In Settings, each goal and funnel is a block with its Remove button. Buttons and links react on at least 44 px.
- When the backend does not answer, each page says it in one sentence, with Retry. The technical text is in "Details".
- On the first day of a site, Today and Yesterday say "No data in the period before." and show no "0%".
- A viewer has no Settings link. Settings says that it is for owners, and a private site says that this identity cannot read it.
- With no filter, the lists of goals, funnels and event properties do not ask you to remove the filters. The details of the goals also have the conversions.
- The dashboard has better contrast, and names for screen readers, in the menus, the tables and the header. The skip link is readable.
- The landing page has a page for a wrong address. It says that the salt of the day goes at midnight in the time zone of the site, and its live panel does not say "Live" with no numbers.
- Each label under the chart stands under its point at each width. A label that has no room is not shown, and no label is cut.
- On a phone, the Events list shows the whole name of an event, the field of the setup code shows the whole code, and the filters, the funnel menu and the note field react on 44 px.
- The lists say what is missing: a list with visitors but no rows says that the country (or the page, the browser) is not known, a goal with no rate keeps its revenue in the right column, and a new site says "No visits yet.".
- In a range of one day, the button of an event opens its properties and does not look like a chart.
- A signed-out visitor can sign in from the message of a new dashboard, of a private site and of Settings. An owner who signs in keeps the Settings link.
- In Settings, each form and help text is in the card of its section. A wrong field gets a red border, also in the form of the first site.
- The README is a short guide now. The reference text is in `docs/`. The help links of an installed dashboard open the matching part there.

### Backend canister

- **After this upgrade, the backend cannot go back to version 0.2.2 or older.** The new backend stores data that the older program does not know, so the network refuses the older program. After the upgrade, read the log with `icp canister logs analytics -e ic`. A line that starts with "The daily reset of the site" names a site with a problem.
- If you want a way back, take a snapshot of the backend before the upgrade: `icp canister stop analytics -e ic`, then `icp canister snapshot create analytics -e ic`, then `icp canister start analytics -e ic`. To go back, stop the canister, run `icp canister snapshot restore analytics <snapshot-id> -e ic`, and start it again. The restore brings back the older program and its data. All data collected after the snapshot is lost, and the canister counts no page views while it is stopped. These commands were tested with `icp` 1.8.0 on a local network, not on an engine.
- The country filter works for new page views and events. Before, each raw hit was stored with the country "(none)", so the filter found nothing for a country. Raw hits from before the upgrade keep "(none)".
- The reset at midnight stays fast with several busy sites. Before, two sites with 20000 visitors each on one day could stop the reset, and then the sites counted no more page views. The upgrade keeps the visits in progress.
- A problem in the reset of one site no longer stops the reset of the other sites, the timer of the next midnight or the page views of the site.
- One site stores at most 3000000 pairs of a visitor and a key (a page, a referrer, an event and so on) for each day. Above that, new pairs count as views and sessions, not as visitors of the key. This limits the memory that forged page views can fill.
- The first page view of a day waits a short time for a new salt. If the local midnight of the site passes in that time, the page view now counts on the new day. If an owner removes the site in that time, nothing is stored. The reset also drops the session state of removed sites.

## 0.2.2

The dashboard gives a script tag that measures more, and the sites page raises no false alarm for a quiet site.

Upgrade an installed app with the `icp` CLI (see Upgrade in the README). Do not upload the bundle again: an upload creates new canisters.

- The first screen of the landing page shows the install button, a link to the live dashboard and the top of the live panel on a laptop. On a phone, the header of the landing page and of the docs has a menu with all the links.
- The sites page raises no false alarm for a quiet site. "Tracker silent" shows only to an owner, and only when a site had 20 page views or more in the 24 hours before and none in the last 24 hours. The install tag shows only for a site with no visits in the last 8 days.
- The dashboard gives the script tag with a choice of what it measures: page views only (the default), or also time on page, scroll depth, outbound links and downloads. The choice is in the install guide of a new site, and in Settings under "Script tag" in the menu of each site.

## 0.2.1

A fix release. A beacon that the backend refuses now gets the right HTTP status, and the docs link straight to the bundle.

Upgrade an installed app with the `icp` CLI (see Upgrade in the README). Do not upload the bundle again: an upload creates new canisters.

- A beacon from an origin that is not allowed, or for a site that does not exist, now gets 403 through the HTTP gateway, not 503. The beacon is not counted, as before. A body over 2048 bytes gets 400, a full site limit gets 429, and an unknown path gets 404. Before, the gateway showed 503 for these too.
- The feature cards of the landing page show the current dashboard: Realtime as a line, the change chips, the lists with the visitors and the share, and the same switch as in Settings. The text names channels, countries, time on page, scroll depth, outbound links, downloads, goals, funnels and invite links.
- The README and the docs have a direct download link for `cloud-engine-analytics.icp`. It always gives the newest release. The landing page also links to the release page, which has the notes and `SHA256SUMS`.

## 0.2.0

Install with no terminal: drop the bundle on the engine console, enter the setup code from the log, and invite your team with a link. `tracker.auto.js` now measures the time on page and the scroll depth.

Upgrade an installed app with the `icp` CLI (see Upgrade in the README). Do not upload the bundle again: an upload creates new canisters.

### Access

- The first owner needs no CLI. After the install, the backend writes a one-time setup code to its log. Open the Logs tab of the Backend canister in the engine console, copy the code, and enter it in the dashboard. Each member of the engine can read this log, so the code works only while there is no owner.
- Owners give access with invite links. In Settings, "Invite a person" makes a link for an owner or for a viewer of one site. The link works one time and ends after 7 days. Settings lists the open links, and "Revoke" ends one.
- Settings has one "Access" panel in place of "Invites", "Viewers" and "Owners", and it comes after "Sites". "Invite a person" is its main action. "People" is one list of the owners and the viewers of each site, with the role of each person. "Add by principal" holds the forms for a person who sent a principal. The older links to `#owners-section`, `#viewers-section` and `#invites-section` open the new panel.
- A signed-in person with no access now sees how to get it: the setup code step while there is no owner, and "ask an owner for an invite link" after that.
- `add_owner`, `set_owners` and `add_viewer` still work with the `icp` CLI. A controller can use them if all owners lose their access.
- New canister methods: `has_owner`, `claim_owner`, `print_setup_code`, `create_invite`, `list_invites`, `revoke_invite` and `accept_invite`.

### Landing page and docs

- The live panel at the top of the landing page is now a small copy of the dashboard: five tiles and a blue line chart of the days, with the value of a day on hover or with the arrow keys. A link under it opens the live dashboard.
- The panel shows its frame at once, and the numbers move nothing when they arrive. The page loads 7 kB of script for it, not 93 kB, and makes one call, not two.
- The cards "Now" and "What changed" show what the dashboard shows: the online pill with the page views of the last 30 minutes, and the rows that moved most.
- The headline stays in place when the web font arrives.
- The install section of the landing page leads with the path with no terminal: download the bundle, drop it on the engine console, enter the setup code, add the tag. The `icp` CLI path is second, under "Use the icp CLI".
- A long command wraps in each code block of the landing page and the docs. No part of a line is hidden.
- The landing page and the docs name the `ic_env` cookie that the asset canister of the platform adds to the HTML pages. The script and the beacon set no cookie.
- The landing site has `robots.txt`, `sitemap.xml`, share tags on the docs page and a `Cache-Control` header for its styles, scripts and images.
- The share image shows the current hero and the live panel. The description tags say "One file, no terminal". The site has `favicon.ico` and `apple-touch-icon.png`.
- The landing page and the docs use `tracker.auto.js` with outbound links and downloads, so the live dashboard shows time on page, scroll depth and the clicks on GitHub. The receipt says that one more beacon sends these values when you leave, and that a click on a link to another site sends the name of that site.
- The live panel opens on 30 days. The menu links go to `/` and `/docs/`.
- The docs no longer name an npm package. There is none.

### First steps

- A new dashboard says so before the sign-in: "This dashboard is new." After the setup code, the page goes to "Add your first site" and says "You are the owner."
- A site with no data shows a guide with three steps: copy the tag, put it in the `<head>` of each page, and open the site. Under "No visit shows", the page lists the usual reasons, each with a link to the docs. The period and filter controls show when the first visit comes.

### Sites page and memory

- The sites page has no Engine panel. Settings shows the memory of the backend, and it shows cycles only when the balance is above 0. The warning for low memory stays on each page.
- Settings says "Memory reserved" in place of "Memory used", because the number includes free space.
- With three sites or fewer, the sites page has no search and no sort. The second "Add a site" link is gone.

### Speed

- The site page and the sites page send their first queries at the same time, so the numbers show sooner.
- A browser now keeps `tracker.js` and `tracker.auto.js` for one day, so a page view does not ask for the script again. A new tracker version reaches a returning visitor up to one day later.

### Site page

- A site with no data in the period before has no "What changed" panel: the chart foot says it one time. Its tiles have no empty line under the numbers, and the same is true with the comparison off. The page takes this shape from the second load of the address in a tab. On the first load the tiles keep the line, and the lists move up one time when the data arrives.
- Locations uses the countries from the IP when they cover half of the visitors of the range or more. Below that, the list and the map use the approximate countries from the time zone, which cover each visitor.
- With a filter on an unknown country and a filter on a country, each filter chip opens its own filter.
- The "About these numbers" button of the chart foot says how visit duration and bounce rate are counted.

### Tracker

- `/` and `/index.html` are one page in each case, and so are `/docs/` and `/docs/index.html`. The canister did this before for a plain path. Now it is also true for a hash route (`/index.html#/about` counts as `/about`), for a path pattern, and for a route change between the two paths. A goal or a funnel step with `/docs/index.html` is saved as `/docs/`. Days stored by an older canister version keep their paths.
- `tracker.auto.js` measures the time on page and the scroll depth, and the Engagement tab of the Pages panel shows them. It sends one more beacon at most for each page view, with no cookie, no browser storage and no ID. The script is now about 2.5 kB gzipped. `tracker.js` does not change.

### Pages

- The Engagement tab has a head for the scroll depth, and "Time on page" is above its own column.
- On a short page the footer sits at the bottom of the window. The sites page, the site page and the "page not found" page now do this like Settings.
- A private site says "This site is private. Sign in to see it." to a visitor who is not signed in. A viewer can also see the site, so the text does not name the owner.
- A site that you cannot see, or that does not exist, shows no range bar, no "Filter" and no "Share".
- Ctrl+K opens the command palette again also right after Escape or "Close".

## 0.1.0

The first release. Cloud Engine Analytics is privacy-first web analytics for sites on the Internet Computer. It runs on your own cloud engine as two canisters: the analytics canister (it receives and stores the data) and the dashboard app. The README has the full guide.

### Install

- `cloud-engine-analytics.icp` is a bundle that is ready to deploy. Drop it on "Upload a bundle" in the engine console, or unpack it and run `icp deploy` with the `icp` CLI. No build tools are needed.
- After the install, make yourself an owner with one `add_owner` call. The dashboard shows the command.
- Upgrade with the `icp` CLI. The data stays. Do not upload the bundle again to upgrade: an upload creates new canisters.
- The release also has `analytics.wasm`, `app.wasm.gz` and `SHA256SUMS`. To build from the source, use `scripts/install.sh`.

### Tracker

- One script tag: `tracker.js`, about 1.6 kB gzipped. It sets no cookie and writes no browser storage.
- It sends a page view on page load, on a route change of a single-page app (`pushState`, back and forward) and on a hash route change.
- Custom events with `cea.track(name)`, with optional properties and revenue.
- `tracker.auto.js` (about 2.1 kB gzipped) also sends events for outbound links and file downloads, if you turn them on.
- Path patterns group paths such as `/proposal/123` into `/proposal/:id`.
- To leave out your own visits, set `localStorage.cea_ignore = "true"` in your browser. To test on localhost, add `data-allow-localhost="true"`.

### Dashboard

- A sites page with the last 24 hours of each site, and a page for each site.
- Six numbers: visitors, page views, sessions, views per session, bounce rate and visit duration, each with the change against the period before.
- Periods: Realtime, Today, Yesterday, 7 days, 30 days, This month, 12 months and a custom range. A chart over time and a grid by hour.
- Panels: sources (channels, referrers, UTM tags), pages (top, entry, exit), locations (countries, map, languages), devices (browsers, systems, screens), events with their properties, goals with revenue, and funnels.
- A click on a row filters the page. Filters support "is", "is not" and "contains", and work on the last 90 days.
- A time zone for each site: days start at the local midnight of the site.
- Owners sign in with Internet Identity. An owner can add read-only viewers to a site, or make a site public.
- Share a view as a link, a sentence or a picture. Export lists as CSV. Add dated notes to the chart (they stay in your browser).
- A reload shows a frame with the shape of the last report, so the page does not move when the data arrives. For this the app keeps only the shape of the last view (no number of a report) in `sessionStorage`, and sign-out removes it.
- Before the first owner exists, the dashboard shows the steps to become the owner and the whole `add_owner` command, with a Copy button.
- A command palette (Ctrl+K or Cmd+K), keyboard shortcuts, light and dark themes, and a layout for phones.

### Privacy

- No cookies and no persistent identifier. A visitor is a hash of the IP, the User-Agent and the site, with a salt that changes each day. The hash is deleted at the midnight of the site.
- The IP is never stored. The country comes from the IP at the gateway, and only the 2-letter country code is stored.
- The data lives in your canister on your engine. No other service receives it.

### Analytics canister

- It stores daily numbers for 396 days, with monthly rollups, and one small row for each page view and custom event of the last 90 days (for the filters). A row has no IP, no User-Agent and no visitor hash.
- Limits against abuse: 30 beacons per minute for one visitor, 3000 per minute for one site, 100000 visitors and 500000 rows for one site and day. When the memory is almost full, the canister refuses new beacons, so that an owner can still delete data.
- The methods answer a wrong caller or an unknown site with `variant { err }`, not with a trap.
- Queries for other tools: `stats`, `filtered_stats`, `hourly`, `realtime`, `live`, `overview`, `conversions`, `funnel` and `version`. The query `get_api_doc()` returns a guide to the API for an AI agent.

### Known limits

- The numbers are close, not exact. A browser whose IP changes between two page views counts as a new visitor with a new session.
- Time on page and scroll depth: the canister and the dashboard are ready, but the tracker does not send this data yet. See ROADMAP.md.
- The tracker is not an npm package yet. Use the script tag.
