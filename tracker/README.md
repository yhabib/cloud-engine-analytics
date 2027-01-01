# cloud-engine-analytics

Privacy-friendly web analytics for sites on the Internet Computer. This package sends page views and custom events to your own analytics canister. The tracker sets no cookie and writes no localStorage or sessionStorage; it only reads the `cea_ignore` opt-out flag that the owner sets by hand.

## Install

This package is not on npm. To use the tracker on a site, add the script tag that the [main README](../README.md#add-the-script-tag) describes. To use this package, build it from the source: run `npm ci` in the root of the repository, then `npm run build:lib -w tracker`.

## Use

```ts
import { init } from "cloud-engine-analytics";

const tracker = init({
  siteId: "my-site",
  canisterUrl: "https://<your-backend-id>.icp.net",
});
```

`init({ siteId, canisterUrl, hashRoutes?, pathPatterns?, allowLocalhost?, autoEvents? })`:

- `siteId` and `canisterUrl` are the values of `data-site-id` and `data-canister-url` of the script tag.
- `hashRoutes` defaults to `true`. `false` turns off page views on hash route changes (`/#/about` counts as `/about`).
- `allowLocalhost` defaults to `false`. `true` sends from localhost while you test, like `data-allow-localhost="true"` of the script tag.
- `pathPatterns` is a list like `["/proposal/:id"]` that groups matching paths.
- `autoEvents` accepts `["outbound", "downloads"]` or either option on its own. It sends no automatic events by default.

`init` returns an object with `track`. Calling `init` again with the same site ID and canister URL returns the tracker already started.

Nothing is sent on localhost (`localhost`, `*.localhost`, `127.*`, `0.0.0.0`, `::1`) unless you pass `allowLocalhost: true`, or when `navigator.webdriver` is true.

## Keep your own visits out

Run this once per browser and origin in the browser console on the site's own origin:

```js
localStorage.cea_ignore = "true";
```

The tracker then sends nothing and logs one line (`cea: ignored (cea_ignore)`) to the console. Undo it with `localStorage.removeItem("cea_ignore")`. The tracker only reads the flag.

## Test on localhost

With `allowLocalhost: true` the tracker sends from localhost. The localhost origin, with its port (for example `http://localhost:5173`), must be in the allowed origins of the site (add it with `add_site`, or use a separate test site), or the canister refuses the beacons. A `file://` page still sends nothing, so serve the page with a local HTTP server. Remove the option, or the origin, for production.

## Custom events

`track(name, value?)` records a custom event. The optional `value` is one string, and the canister stores the event as `name:value`. You can also pass an object `{ value?, props?, revenue? }` to attach custom properties or a revenue amount to the event.

```ts
tracker.track("wallet_connect", "plug"); // stored as "wallet_connect:plug"
tracker.track("signup");
tracker.track("signup", {
  value: "hero",
  props: { plan: "pro", seats: 3, trial: false },
});
```

Property values are converted to text before sending: strings are sent as is, finite numbers as `String(n)`, and booleans as `"true"` or `"false"`. Any other value (such as `null`, an object, `NaN`, or `Infinity`) is skipped.

- The canister keeps at most 8 properties per event. Names must be 1 to 32 characters of `A-Z`, `a-z`, `0-9`, or `_`, and values are cut to 64 characters.
- Properties are kept for 90 days with the raw hits only.
- The encoded beacon body is limited to 2048 bytes. If a call exceeds that limit, the tracker drops properties from the end until it fits.
- Do not put personal data in a property: no email, no name, and no user ID.

### Revenue

Pass `revenue: { amount, currency }` to record how much money a custom event brought in:

```ts
tracker.track("purchase", { revenue: { amount: 19.99, currency: "USD" } });
tracker.track("purchase", {
  value: "pro",
  props: { seats: 3 },
  revenue: { amount: "49.00", currency: "EUR" },
});
```

- `amount` is a number (rounded to 3 decimals) or decimal text such as `"49.00"`, sent as given. `currency` is 3 letters, for example `"USD"`.
- It can be used together with `value` and `props`.
- The tracker sends nothing for a missing or non-object `revenue`, a non-finite amount (`NaN`, `Infinity`), or a currency that is not a string.
- The canister drops the revenue, and keeps the event, when the amount is negative, has more than 3 decimals, or is above 1 billion units, or when the currency is not exactly 3 letters (lower case is stored as upper case).
- Page views never carry revenue.
- The canister stores only an amount and a currency, never payment data. Do not send card numbers, names, or order details.

With `autoEvents` enabled, primary and middle clicks on HTTP or HTTPS links can record these custom events.

- `outbound` sends an `outbound` event when the destination host differs from the page host. The value is the destination host, including its port if present.
- `downloads` sends a `download` event for links with recognized file extensions, such as PDF or ZIP. The value is the last path segment, decoded when possible and cut to 64 characters. Downloads on any host count.

This package does not measure the time on page and the scroll depth. Use the script `tracker.auto.js` for that.

When both options are enabled, a download link records only the `download` event.

## Server-rendered apps

Importing the package is safe where there is no `window` (Next.js, SvelteKit, Astro and so on). `init` called on the server returns a tracker whose `track` does nothing. Call `init` once on the client, for example on mount:

```tsx
import { useEffect } from "react";
import { init } from "cloud-engine-analytics";

export function Analytics() {
  useEffect(() => {
    init({ siteId: "my-site", canisterUrl: "https://<your-backend-id>.icp.net" });
  }, []);
  return null;
}
```

## Docs

The full docs of the script (the script tag and its `window.cea` API, beacons, recipes) are at https://github.com/yhabib/cloud-engine-analytics/blob/main/docs/tracker.md. The README of the repository has the install of the canisters: https://github.com/yhabib/cloud-engine-analytics.

## License

Apache-2.0
