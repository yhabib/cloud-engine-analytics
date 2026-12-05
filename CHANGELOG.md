# Changelog

Every release is a git tag vX.Y.Z. The versions follow the version field of tracker/package.json. The newest releases come first.

## Unreleased

## 0.1.0

The first tagged release.

### Analytics canister

- Receives page view and custom event beacons with `POST /e?site=<id>`, checked against the allowed origins of the site, with rate limits per visitor and per site. Beacons from bots, crawlers and headless browsers are answered with 204 and not counted.
- Stores daily aggregates per site for 13 months, by path, referrer, UTM source, medium and campaign, `ref`, device class, browser, OS, language and time zone, with bounces. It never stores single hits or IPs.
- Keeps monthly rollups, and hourly totals of the last 8 days.
- Keeps per-minute totals of the last 30 minutes and counts live visitors of the last 5 minutes.
- Offers `stats`, `hourly`, `realtime`, `live` and `overview`, the last one returning the hourly totals of all readable sites in one call.
- Manages sites, owners, viewers and public sites: `add_site`, `list_sites`, `remove_site`, `set_site_public`, `list_public_sites`, `set_path_patterns`, `add_owner`, `remove_owner`, `set_owners`, `add_viewer`, `remove_viewer`, `list_viewers` and `delete_site_data`.
- A viewer can read one site with `stats`, `hourly`, `live`, `realtime` and `overview`, and can change nothing.
- The methods that can fail return `variant { ok: ...; err: text }` instead of trapping.

### Dashboard app

- `/` shows a grid of site cards with the visitors of the last 24 hours, a sparkline and the change, loaded with one `overview` call. `/sites` and `/sites/<site>` lead to the same pages.
- `/site/?id=<site-id>` shows one site with ranges (realtime, today, yesterday, 7d, 30d, mtd, 12m), metrics (visitors, views, sessions, views per session, bounce rate) and a world map.
- Owners can add dated notes to a site. They show as markers on the chart and are stored in the browser only.
- `/settings/` manages sites, allowed origins, path patterns, public sites, viewers, stored data and owners.
- Owners and viewers sign in with Internet Identity. Public sites open without signing in.

### Tracker

- The tracker script `tracker.js` sends a beacon on page load, on each route change and on a hash route change (`/#/about` is recorded as `/about`), with no cookies and no storage. It offers `cea.track(name, value)` for custom events.
- `data-path-patterns` groups paths such as `/proposal/:id` in the browser. `data-hash-routes="false"` turns off hash route page views.
- The npm package `cloud-engine-analytics` is built from `tracker/` (ES module with type declarations).

### Install

- `scripts/install.sh <subnet-id>` checks the tools, deploys both canisters to the subnet and prints the dashboard URL and the next step.

### Landing page

- The landing page presents the project and tracks itself with the site ID `landing`.

### Releases

- Releases attach the analytics and app WASM files with their SHA-256 hashes.
