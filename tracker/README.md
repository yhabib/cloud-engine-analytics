# cloud-engine-analytics

Privacy-friendly web analytics for sites on the Internet Computer. This package sends page views and custom events to your own analytics canister, The tracker sets no cookie and writes no localStorage or sessionStorage; it only reads the `cea_ignore` opt-out flag that the owner sets by hand.

## Install

```sh
npm install cloud-engine-analytics
```

## Use

```ts
import { init } from "cloud-engine-analytics";

const tracker = init({
  siteId: "my-site",
  canisterUrl: "https://<your-backend-id>.icp.net",
});
```

`init({ siteId, canisterUrl, hashRoutes?, pathPatterns?, exclude?, allowLocalhost?, autoEvents? })`:

- `siteId` and `canisterUrl` are the values of `data-site-id` and `data-canister-url` of the script tag.
- `hashRoutes` defaults to `true`. `false` turns off page views on hash route changes (`/#/about` counts as `/about`).
- `allowLocalhost` defaults to `false`. `true` sends from localhost while you test, like `data-allow-localhost="true"` of the script tag.
- `pathPatterns` is a list like `["/proposal/:id"]` that groups matching paths.
- `exclude` is a list like `["/admin/*", "/settings", "/user/*/edit"]`, equivalent to `data-exclude="/admin/*, /settings, /user/*/edit"` on the script tag. The tracker sends no page views or events on matching paths. It checks the whole path after joining hash routes and before grouping. Matching is case-sensitive and ignores one trailing slash of the path except on `/`, so a rule must not end with `/` (it would never match). A single `*` matches any number of characters within a segment, and `**` can also match slashes. The tracker uses the first 30 rules that start with `/`.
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

`track(name, value?)` records a custom event. The optional `value` is one string, and the canister stores the event as `name:value`.

```ts
tracker.track("wallet_connect", "plug"); // stored as "wallet_connect:plug"
tracker.track("signup");
```

With `autoEvents` enabled, primary and middle clicks on HTTP or HTTPS links can record these custom events.

- `outbound` sends an `outbound` event when the destination host differs from the page host. The value is the destination host, including its port if present.
- `downloads` sends a `download` event for links with recognized file extensions, such as PDF or ZIP. The value is the last path segment, decoded when possible and cut to 64 characters. Downloads on any host count.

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

The full docs (install of the canisters, the script tag and its `window.cea` API, beacons, recipes) are at https://github.com/yhabib/cloud-engine-analytics#tracker. The repository is https://github.com/yhabib/cloud-engine-analytics.

## License

Apache-2.0
