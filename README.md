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

The gateway forwards all request headers and adds `X-Real-IP`. The canister hashes the IP with a daily salt, for unique visitors and rate limits. The analytics data never stores the IP.

The country is approximate for now. The gateway computes it but does not forward it. Until the gateway adds a header, the country comes from the browser time zone, and the dashboard labels it "approximate".

## Beacons

The beacon is `POST /e?site=<id>`. The `Origin` header must be one of the origins of that site, otherwise the canister answers 403. The visitor hash is the SHA-256 of `X-Real-IP`, `User-Agent`, the site ID and a random salt that changes each UTC day. Only the current day's salt is kept, and the IP is never stored in analytics state. A visitor hash may send 30 beacons per minute and a site 3000 per minute, otherwise the canister answers 429.

## Sites

An owner adds a site with an ID and its allowed origins using `add_site`. Calling it again with an existing ID replaces the origins of that site. `list_sites` lists the sites and `remove_site` removes one. Only a controller can change the owner list with `set_owners`.

An owner can mark a site public with `set_site_public`. `list_sites` shows the flag, and the stats of a public site are open to every caller.

- A site ID is 1–64 characters of `a-z`, `0-9` and `-`.
- Origins are stored lowercase without a trailing slash, as `scheme://host[:port]`.

## Tracker

Add the script to every page of the app:

```html
<script defer src=".../tracker.js" data-site-id="SITE" data-canister-url="https://<canister-id>.icp0.io"></script>
```

- `data-site-id` is the site ID added with `add_site`.
- `data-canister-url` is the canister URL. The script posts to that URL plus `/e`.

The script sends one beacon on page load and one more on each route change to a new path (`pushState`, `replaceState` and back/forward). A hash change or a change that keeps the path sends nothing. It does nothing on localhost.

One beacon contains the type (`pageview` or `event`), the site, a random session ID kept in `sessionStorage`, the path, the referrer, the UTM parameters, the time zone and the screen width. It uses no cookie and no `localStorage`.

To record a custom event, call `icpboard.track(name, props)`. `props` is optional and holds strings, numbers or booleans:

```js
icpboard.track("signup", { plan: "pro" });
```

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
