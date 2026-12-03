# cloud-engine-analytics

Privacy-first web analytics for apps on an ICP cloud engine. The data stays on the engine of the app owner.

## What the user gets

- Page views, sessions, unique visitors, top pages, sources, devices and countries.
- Custom events.
- No cookies and no consent banner.

## How it works

1. The app adds one script tag.
2. The script sends a plain HTTP POST for each page view.
3. The gateway turns the POST into an update call on a Motoko analytics canister.
4. The canister stores daily aggregates only.

The gateway forwards all request headers and adds `X-Real-IP`. The canister hashes the IP with a daily salt, for unique visitors and rate limits. The analytics data never stores the IP; the header probe (below) keeps it only in the last 20 raw calls.

The country is approximate for now. The gateway computes it but does not forward it. Until the gateway adds a header, the country comes from the browser time zone, and the dashboard labels it "approximate".

## Header probe

`POST /e` is upgraded to an update call. The canister keeps the names and values of the headers of the last 20 such calls. This includes the `X-Real-IP` header the gateway adds, so the stored values include IP addresses for those calls. Owners read them with `recent_headers`, and only a controller can change the owner list with `set_owners`.

## Beacons

The beacon is `POST /e?site=<id>`. The `Origin` header must be one of the origins of that site, otherwise the canister answers 403. The visitor hash is the SHA-256 of `X-Real-IP`, `User-Agent`, the site ID and a random salt that changes each UTC day. Only the current day's salt is kept, and the IP is never stored in analytics state. A visitor hash may send 30 beacons per minute and a site 3000 per minute, otherwise the canister answers 429.

## Sites

An owner adds a site with an ID and its allowed origins using `add_site`. Calling it again with an existing ID replaces the origins of that site. `list_sites` lists the sites and `remove_site` removes one.

- A site ID is 1–64 characters of `a-z`, `0-9` and `-`.
- Origins are stored lowercase without a trailing slash, as `scheme://host[:port]`.

## Layout

- `canister/`: the Motoko analytics canister.
- `tracker/`: the tracking script (under 1.5 kB, gzipped).
- `landing/`: the landing page and the dashboard.
- `scripts/ci.sh`: the checks that CI runs on each pull request.

A merge to `main` deploys the parts that changed. A tag releases the canister WASM.

## Demo

The landing page tracks itself and links to its own public dashboard.

## Where it goes

The cloud engine console installs the released WASM as a platform canister and shows an Analytics tab on the canister page.
