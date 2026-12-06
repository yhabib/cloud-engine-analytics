# cloud-engine-analytics

Privacy-friendly web analytics for sites on the Internet Computer. This package sends page views and custom events to your own analytics canister, with no cookie, no localStorage and no sessionStorage.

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

`init({ siteId, canisterUrl, hashRoutes?, pathPatterns? })`:

- `siteId` and `canisterUrl` are the values of `data-site-id` and `data-canister-url` of the script tag.
- `hashRoutes` defaults to `true`. `false` turns off page views on hash route changes (`/#/about` counts as `/about`).
- `pathPatterns` is a list like `["/proposal/:id"]` that groups matching paths.

`init` returns an object with `track`. Calling `init` again with the same site ID and canister URL returns the tracker already started.

Nothing is sent on localhost (`localhost`, `*.localhost`, `127.*`, `0.0.0.0`, `::1`) or when `navigator.webdriver` is true.

## Custom events

`track(name, value?)` records a custom event. The optional `value` is one string, and the canister stores the event as `name:value`.

```ts
tracker.track("wallet_connect", "plug"); // stored as "wallet_connect:plug"
tracker.track("signup");
```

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
