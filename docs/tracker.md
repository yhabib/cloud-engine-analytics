# Tracker

This file describes the script, its options, its events and the format of the beacons. Back to the [README](../README.md).

Add the script to every page of the app:

```html
<script
  defer
  src="https://<your-dashboard-id>.icp.net/tracker.js"
  data-site-id="SITE"
  data-canister-url="https://<your-backend-id>.icp.net"
></script>
```

- `data-site-id` is the site ID added with `add_site`.
- `data-canister-url` is the canister URL. The script posts to that URL plus `/e?site=<site-id>`.
- `data-path-patterns` (optional) is a list of path patterns separated by spaces and/or commas, for example `data-path-patterns="/proposal/:id /user/:principal"`. Invalid patterns are ignored.

The tracker groups the path with these patterns before it sends the beacon, so the raw ID never leaves the browser. The canister applies its own list afterwards.

The tag must be a classic script (`<script defer ...>`), not `type="module"`, because `document.currentScript` is null in a module script and the tracker then does nothing.

The script sends one page view when the page is shown (a prerendered page waits until it is shown; a page never shown is not counted), one on `pushState`, back/forward or a hash route change to a new path, and one on a restore from the back/forward cache. `replaceState` never counts a page view: for example, a client redirect from `/` to `/en` counts one view, of `/`. A change that keeps the path sends nothing. It does nothing on localhost unless you set `data-allow-localhost="true"` (see Test on localhost below). The tracker starts once per site ID and canister URL, so two tags do not count twice.

A hash change to a route hash (`#/...`) sends a page view whose path is the pathname joined with the route, without the `#` and without any query or second `#` in the fragment: `/#/about` is recorded as `/about`, and `/app/#/about?token=x` as `/app/about`. A trailing `index.html` of the pathname is cut, so `/` and `/index.html` are one page. A plain anchor like `#section` sends nothing. Custom events use the same path. To turn this off, add `data-hash-routes="false"` to the script tag: the script then ignores the hash and records only the pathname. Known limit: a hash route `/#/about` and a real page `/about` on the same site are recorded as the same path.

Call `window.cea?.track(name)` to record a custom event. The optional call does nothing if the tracker is blocked or still loading and `window.cea` is absent. Pass a string as the second argument to record an event value, as in `window.cea?.track("wallet_connect", "plug")`, stored as `wallet_connect:plug`. To attach custom properties or revenue, use `window.cea?.track(name, { value, props, revenue: { amount, currency } })`. All fields are optional.

```js
window.cea?.track("purchase", {
  value: "pro",
  props: { plan: "pro", seats: 3, trial: false },
  revenue: { amount: 19.99, currency: "USD" },
});
```

The tracker sends property strings as given, finite numbers as `String(n)`, and booleans as `"true"` or `"false"`. It skips objects, `null`, `NaN`, infinities and other unsupported values. For `revenue`, the tracker sends `a` and `q` only when `revenue` is an object whose `amount` is a finite number (rounded to 3 decimal places) or a string and whose `currency` is a string; otherwise it sends neither. When the encoded body exceeds 2048 bytes, the tracker drops properties from the end until the body fits or no properties remain (`a` and `q` are never dropped).

The tracker leaves validation to the canister. For properties, the canister keeps the first 8 valid properties in body order: names must have 1 to 32 characters from `A-Z`, `a-z`, `0-9` and `_`, repeated keys keep only the first pair, leading and trailing spaces are trimmed, empty values are skipped, and the rest are cut to 64 characters. For revenue, `amount` must be 0 to 1,000,000,000 with at most 3 decimal places (no sign, exponent or comma) and `currency` must be 3 ASCII letters (stored upper case, at most 1000 distinct currencies per day); invalid revenue is ignored without rejecting the event. Both properties and revenue are kept for 90 days. **Never put personal data in a property. This includes email addresses, people's names and user IDs.**

To keep custom event calls made before `tracker.js` runs, put this inline classic script before the tracker tag:

```html
<script>
  window.cea = window.cea || {
    q: [],
    track: function (n, v) {
      cea.q.push([n, v]);
    },
  };
</script>
```

The queue accepts the object form as well as the string form. When `tracker.js` loads, it sends the queued calls in order after the first page view. A Content Security Policy without `'unsafe-inline'` must allow this inline script with a hash or nonce in `script-src`.

## Outbound links and downloads

There are two scripts. `tracker.js` is the default (about 1.6 kB gzipped) and ignores `data-auto-events`. `tracker.auto.js` is the same tracker plus automatic events and [time on page and scroll depth](#time-on-page-and-scroll-depth) (about 2.5 kB gzipped). The dashboard serves both, at `https://<your-dashboard-id>.icp.net/tracker.js` and `https://<your-dashboard-id>.icp.net/tracker.auto.js`.

Automatic events are off by default. To turn them on, swap the `src` to `tracker.auto.js` and add `data-auto-events="outbound,downloads"`:

```html
<script
  defer
  src="https://<your-dashboard-id>.icp.net/tracker.auto.js"
  data-site-id="SITE"
  data-canister-url="https://<your-backend-id>.icp.net"
  data-auto-events="outbound,downloads"
></script>
```

The tokens are separated by commas or spaces. Either one alone works, for example `data-auto-events="downloads"`.

What counts:

- A left click or a middle click on a link to an `http` or `https` URL. A right click never counts, and neither do `mailto:`, `tel:` and similar links.
- `outbound` with the link host as value, when the host differs from the host of the page. The value has no path and no query.
- `download` with the file name as value (cut to 64 characters), when the path of the link ends with one of these extensions: `pdf`, `csv`, `txt`, `rtf`, `doc`, `docx`, `xls`, `xlsx`, `ppt`, `pptx`, `odt`, `ods`, `odp`, `epub`, `zip`, `7z`, `rar`, `gz`, `tgz`, `bz2`, `xz`, `dmg`, `exe`, `msi`, `pkg`, `deb`, `rpm`, `apk`, `iso`, `mp3`, `wav`, `flac`, `m4a`, `ogg`, `mp4`, `mov`, `avi`, `mkv`, `webm`.
- A download link to another host counts as `download` only. One click sends one event.

The events are stored as `outbound:docs.example.org` and `download:report.pdf`, and show with the other custom events in the dashboard.

The feature sets no cookie and writes no `localStorage` or `sessionStorage`. The path and query of an outbound link are never sent. Nothing is sent where the tracker sends nothing (localhost without `data-allow-localhost`, and `cea_ignore`).

## Time on page and scroll depth

`tracker.auto.js` measures how long a visitor reads a page and how far down the visitor scrolls. It needs no attribute: use `tracker.auto.js` as the `src` of the script tag. `tracker.js` does not measure it. The numbers show on the Engagement tab of the Pages panel.

- Time on page is the time with the page visible and in focus. Time in another tab or another window does not count. The most for one page view is one hour.
- Scroll depth is the lowest point of the page that was in the window, in percent of the page height. A page that fits in the window has 100%.
- The script sends one beacon at most for each page view. It sends it when the visitor leaves the page, changes to another tab or goes to the next route. After that, more time on the same page view does not count. A page that was never in view sends nothing.
- The beacon holds only the path, the seconds and the depth. It has no ID and does not link two page views.
- Each beacon counts for the rate limit of 30 beacons per minute of a visitor. So a visitor has 15 page views per minute, not 30.
- A page that scrolls inside an element, not in the window, always has 100%.

The script sets no cookie and writes no `localStorage` or `sessionStorage` for this. It sends nothing where the tracker sends nothing.

## Keep your own visits out

To keep your own visits out of the statistics, run this once per browser and origin in the browser console on the site's own origin:

```js
localStorage.cea_ignore = "true";
```

The tracker then sends nothing and logs one line (`cea: ignored (cea_ignore)`) to the console. To undo it, run `localStorage.removeItem("cea_ignore")`. The tracker only reads the flag; you set it by hand.

## Test on localhost

Add `data-allow-localhost="true"` to the script tag to send from `localhost`, `*.localhost`, `127.*`, `0.0.0.0` and `::1` while you test. The localhost origin, with its port (for example `http://localhost:5173`), must be in the allowed origins of the site (add it with `add_site`, or use a separate test site), or the canister refuses the beacons. A `file://` page still sends nothing, so serve the page with a local HTTP server. Remove the attribute, or the origin, for production.

## Recipes for dapps

After a wallet or Internet Identity login succeeds:

```js
window.cea?.track("wallet_connect", "plug");
```

After an awaited canister call returns without error, with the method name as the value:

```js
window.cea?.track("canister_call_ok", "transfer");
```

The same works with the `track` of the object that `init` returns. Never send a principal, account ID, wallet address or any other user identifier as the name, value or a property. Values must come from a small fixed set, such as a wallet kind (`ii`, `plug`, `oisy`) or a method name.

## Beacons

The beacon is `POST /e?site=<id>`. The `Origin` header must be one of the origins of that site, otherwise the canister answers 403. The canister checks the site and the `Origin` in the query call, so a rejected beacon gets no update call and is not counted. The error responses of the query call are certified, so the HTTP gateway passes the 403 on to the client. The visitor hash is the SHA-256 of `X-Real-IP`, `User-Agent`, the site ID and a random salt that changes at the local midnight of the site. Each site has its own salt, and a salt lives one local day at most (25 hours at most). Only the current salt of a site is kept, and the IP is never stored in analytics state. The rate limit of a visitor uses the visitor hash (IP, User-Agent, site and the salt of the site), so people behind one shared IP (an office, a VPN, a carrier NAT) with different browsers each get their own limit, and a limit on one site does not affect another site. A client that changes its User-Agent gets a new visitor limit, and the per-site limit of 3000 per minute still caps every site. A visitor may send 30 beacons per minute and a site 3000 per minute, otherwise the canister answers 429. The canister counts the 429 answers of the visitor limit per site and day of the site. When a site is over its own limit, the query call answers 429 and no update call runs. A query cannot store a count, so `rejected` misses most of these beacons in a flood. It stores only counts, without visitor hashes, and applies the same 396-day retention as the other stats. A beacon without `X-Real-IP`, or with an empty one, gets 400. A beacon whose `User-Agent` matches a known bot, crawler, headless browser or uptime monitor (matched case-insensitively on substrings such as `bot`, `crawler`, `spider`, `headless` and the monitor names) gets 204 and is not counted. It does not use the rate limit.

The tracker sends the body as `text/plain` and encodes it with `URLSearchParams` (spaces become `+`). It writes `n p r u m c f l z` in that order, then `v` when the event value is a non-empty string, then `a` (revenue amount) and `q` (revenue currency) when a custom event has a valid `revenue` object, then one `k.<name>=<text>` pair per property in `Object.keys(props)` order. When the body exceeds 2048 bytes, only `k.` pairs are dropped; `a` and `q` are never dropped. Page view beacons carry no `a`, `q` or `k.` keys, and the canister ignores revenue and properties on page views and engagement beacons.

After URL decoding and trimming leading and trailing spaces, the canister parses `a` and `q` for custom events as follows: `a` must be 1 to 10 decimal digits, optionally followed by `.` and 1 to 3 decimal digits, with nothing else (no sign, exponent, comma or inner spaces), giving a value in thousandths (`19.99` -> 19990, `5` -> 5000, `0.5` -> 500) at most `1_000_000_000_000` (1 billion units); `q` must be 3 ASCII letters (`a-z` or `A-Z`) and is stored upper case (`usd` -> `USD`). Revenue is stored only when both `a` and `q` are valid and the beacon is a custom event; otherwise the event is stored as usual with no revenue, and a bad `a` or `q` never returns 400.

The canister also accepts an engagement beacon: the same request, with `n=engagement` in the body. The name `engagement` is reserved, so such a beacon is never a page view, a custom event or a raw hit row. `tracker.auto.js` sends one at most for each page view, with `i=1` (see [Time on page and scroll depth](#time-on-page-and-scroll-depth)). `tracker.js` sends none. Keys:

- `p`: the path of the page view, normalized like the path of a page view (query and hash cut, `/index.html` folded, the path patterns of the site applied).
- `e`: the engaged seconds since the last engagement beacon of that page view, decimal digits only (no sign, space or decimal point), 0 to 3600.
- `d`: the increase of the scroll depth in percent since the last engagement beacon of that page view, decimal digits only, 0 to 100.
- `i`: `1` on the first engagement beacon of a page view. Absent or any other value means not the first.

Other keys are ignored. A beacon whose `e` or `d` is missing, empty, not decimal digits or out of range gets 400. The bot check, the rate limits and the `inspect` check apply as for every beacon. An engagement beacon does not change any count: not the totals, the events, the raw hit rows, the hourly totals, the minutes or the live count. Its path is stored only if that path already has a page view on the same site and day of the site; for any other path the canister answers 204 and stores nothing, so the beacon never adds a key.
