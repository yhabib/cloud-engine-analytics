# cloud-engine-analytics

Privacy-first web analytics for apps on an ICP cloud engine. The data stays on the engine of the app owner.

A personal project by Yusef Habib. It is not a DFINITY product.

![The dashboard of one site in the light theme: six numbers, the chart of the last 30 days, and the lists of sources and pages. All data is sample data.](docs/screenshots/dashboard-light.png)

![The same dashboard in the dark theme.](docs/screenshots/dashboard-dark.png)

- [Product page](https://aupzl-uqaaa-aaacm-aaajq-cai.icp.net/)
- [Live dashboard](https://agjos-yaaaa-aaacm-aaakq-cai.icp.net/site/?id=landing) of the product page
- [Docs](https://aupzl-uqaaa-aaacm-aaajq-cai.icp.net/docs/)

A cloud engine is a subnet of Internet Computer nodes that runs the apps of your team as canisters. [Open Cloud](https://opencloud.org) has the details.

## What the user gets

- Page views, sessions, unique visitors, top pages, sources, devices and countries.
- Custom events.
- A script that sets no cookie and writes nothing to the browser. It only reads the `localStorage` key `cea_ignore`, which you can set to keep your own visits out.

Whether you need consent depends on your country and your use. This is not legal advice.

## What it is not

- It is not made for a normal application subnet. There, each page view costs cycles (see [Cost](#cost)).
- It is not a hosted service. You need your own cloud engine.
- It is not a backup. There is no full export (see [Your data](#your-data-export-delete-uninstall)).

## How it works

1. The app adds one script tag.
2. The script sends a plain HTTP POST for each page view.
3. The gateway turns the POST into an update call on a Motoko analytics canister.
4. The canister stores daily aggregates. For the filters, it also keeps one small row for each page view and custom event of the last 90 days, with no visitor hash, IP or User-Agent.

The gateway forwards all request headers and adds `X-Real-IP` and `X-Country-Code`. The canister hashes the IP with a salt that changes at the local midnight of the site, for unique visitors and rate limits. The analytics data never stores the IP.

No analytics company receives the data. Each request passes the HTTP gateway and the nodes of your engine. They see the IP address, as any web host does.

The canister takes the country of each page view from the `X-Country-Code` header of the gateway (see "Countries from IP"). It keeps only the 2-letter code. The dashboard shows these countries when they cover half of the visitors of the range or more, and falls back to the approximate country from the browser time zone otherwise.

## Install on your engine

The app is installed as two canisters: the backend (`analytics`) and the dashboard (`app`). The engine console shows them as one app, "Analytics". Each release carries a ready-to-deploy bundle, `cloud-engine-analytics.icp`. No git, Node.js build, mops or ic-wasm.

### Install the app on your engine

There are two paths. Both install the same bundle.

#### Path 1: drag and drop in the engine console

1. Download [the newest bundle](https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/cloud-engine-analytics.icp) (`cloud-engine-analytics.icp`). The [release page](https://github.com/yhabib/cloud-engine-analytics/releases/latest) has the notes and `SHA256SUMS`.
2. Open the page "Your apps and services" of your engine and click "Upload a bundle".
3. Drop the file on the dialog. The dialog shows the name "Analytics" and the canister that the app opens at.
4. Click "Install" and keep the tab open until the dialog says that the application is live.

The console creates the two canisters. Their IDs are in the engine console (app "Analytics": Backend and Dashboard).

A second upload makes new canisters with no data. To upgrade, do not upload the new release. Use the `icp` CLI (see [Upgrade](#upgrade)).

#### Path 2: the `icp` CLI

You need the `icp` CLI (`npm install --global @icp-sdk/icp-cli@1.8.0`, or another way from [cli.internetcomputer.org](https://cli.internetcomputer.org/)) and an engine admin account, because only an engine admin can create canisters. The `.icp` file is a gzipped tar archive, so `tar` unpacks it.

Link your engine admin identity, one time:

```sh
icp identity link web <name> --app <engine-console-host>
icp identity default <name>
```

`<engine-console-host>` is the host name in the address bar of your engine console, without `https://`. `<name>` is a name that you choose. `icp identity default <name>` changes the default identity for all your projects. If you do not want this, skip that line and add `--identity <name>` to each `icp` command.

Download the release and check it:

```sh
curl -fsSLO https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/cloud-engine-analytics.icp
curl -fsSLO https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
```

On macOS, use `shasum -a 256 --ignore-missing -c SHA256SUMS` for the last line. The check prints `cloud-engine-analytics.icp: OK`. If it does not, do not install the file. You can check a file for path 1 in the same way.

Unpack the release and deploy it to your engine:

```sh
mkdir analytics && tar -xzf cloud-engine-analytics.icp -C analytics
cd analytics
icp deploy -e ic --engine <your-engine>
```

`--engine <your-engine>` takes the name of the engine. `--subnet <subnet-id>` works too (the subnet ID is on the Settings page of the engine).

After the deploy the canister IDs are in `analytics/.icp/data/mappings/ic.ids.json` and in the engine console (app "Analytics": Backend and Dashboard). The dashboard URL is `https://<app-id>.icp.net`.

The output of the deploy lists a URL for `analytics` and a URL for `app`. Open the URL of `app`, the dashboard. The `analytics` URL is the backend, and it answers 404 "not found" in a browser.

### Add your site

Open the dashboard URL (the "Open" button of the app in the engine console works too). Sign in with Internet Identity.

A new install has no owner. The dashboard says so, and asks for the **setup code**. The person who enters the code becomes the first owner.

1. In the engine console, open the app "Analytics", then the canister "Backend", then its "Logs" tab. After an install with the CLI, `icp canister logs analytics -e ic` shows the same log. Run it in the `analytics` folder.
2. Copy the line that starts with `Setup code:`.
3. Paste it in the dashboard and click "Become the owner".

The code works one time. After that it does not work, and an upgrade does not make a new one.

Who can read the code: each member of your engine can read the log in the engine console, not only a controller of the canister. So each member of the engine can become the first owner, until an owner exists. A person outside your engine cannot read the log. If this is not acceptable for your engine, add the first owner with the CLI (see below) at once after the install: the code then stops.

If the log has no line with a setup code (the log keeps only its newest 4,096 bytes), open "The log has no setup code" in the dashboard and click "Write the code again". The canister writes the same code to the log again, one time in a minute at most.

#### Give access to other people

In `/settings/`, under Access, an owner clicks "Invite a person" and picks a role: owner, or viewer of one site. The dashboard shows a link one time. Send the link to the person in a private message. The person opens it, signs in with Internet Identity and clicks "Accept the invite". Nobody copies a principal.

- A link works one time, for the first person who accepts it, and it ends after 7 days.
- The list "Open invites" shows the open links with their end date. "Revoke" ends a link at once.
- The canister keeps only a hash of the secret of a link. The secret is in the part of the link after `#`, which a browser does not send to a server.
- When an owner is removed, the open links that this owner made stop. A removed owner can have made a link for themselves.
- A link never lowers access: an owner who opens a viewer link stays an owner.
- 20 links can be open at one time.

#### Backup: the `icp` CLI

`add_owner`, `set_owners` and `add_viewer` still work. A controller of the backend canister can add an owner at any time, for example when all owners lost their access. The dashboard shows this command under "Use the icp CLI" while there is no owner.

After an install with the CLI, run it from the `analytics` folder (the repo folder for the source build), with the identity that deployed (a controller). It works there because the folder has `icp.yaml` and the ID mapping:

```sh
icp canister call -e ic analytics add_owner '(principal "<your-principal>")'
```

After an install by upload there is no such folder. Use the ID of the Backend canister from the engine console and `-n ic`. This form works in any folder, and it is the command that the dashboard shows:

```sh
icp canister call -n ic <backend-id> add_owner '(principal "<your-principal>")'
```

For this you need the `icp` CLI with your console identity. The console installs the bundle from your browser with the identity of your console sign-in. Link the CLI to the same sign-in one time, so that the CLI has the same principal: `icp identity link web <name> --app <engine-console-host>`, then `icp identity default <name>` ([Path 2](#path-2-the-icp-cli) explains both). After an upload, the one controller of both canisters is your console identity, and the linked CLI identity is the same principal. So this call works with it. If the call answers "not an owner", the CLI uses another identity: compare `icp identity principal` with the controller of the Backend canister in the engine console.

The command prints `(variant { ok })`. If a controller removes all owners with `set_owners`, the canister makes a new setup code and writes it to the log.

When you are an owner, add a site and its allowed origins.

### Add the script tag

The tracker comes from your own dashboard canister. It posts to your own backend canister.

```html
<script
  defer
  src="https://<your-dashboard-id>.icp.net/tracker.js"
  data-site-id="<your-site-id>"
  data-canister-url="https://<your-backend-id>.icp.net"
></script>
```

### Upgrade

Before you upgrade, read the changelog ([CHANGELOG.md](CHANGELOG.md)) or the releases page for the releases between yours and the new one. Upgrade with the `icp` CLI, also when you installed by upload. Do not upload the new bundle in the console: an upload creates new canisters, and the new backend has no data.

If you installed by upload and have no `analytics` folder yet, follow [the first upgrade after an install by upload](#first-upgrade-after-an-install-by-upload).

Run these commands in the parent folder of `analytics`, not inside it. They download the new bundle, check it, remove the old bundle files, unpack the new ones and deploy:

```sh
curl -fsSLO https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/cloud-engine-analytics.icp
curl -fsSLO https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS && {
rm -rf analytics/canisters analytics/plugins
tar -xzf cloud-engine-analytics.icp -C analytics
cd analytics
icp deploy -e ic
}
```

The `sha256sum` line checks the download. If the check fails, the commands in the braces do not run. On macOS, use `shasum -a 256` in place of `sha256sum`.

The `rm` line removes only `canisters/` and `plugins/`. Without it, old dashboard files stay in the folder and go up again. The folder keeps `.icp/`, so the deploy upgrades the two canisters and keeps the data.

Never use reinstall. It deletes all data.

The IDs of the installed canisters live only in the folder that installed them, in `.icp/data/mappings/ic.ids.json` (`.icp/` is git-ignored in a clone). In a new folder or a new clone without that file, `icp deploy -e ic` does not upgrade the existing canisters. If you lost the file, write it again with the command of step 5 below.

#### First upgrade after an install by upload

An install by upload leaves no folder and no ID file on your computer. Do these steps one time, in this order. After that, use the commands above.

1. Get the two canister IDs from the engine console. In the app "Analytics", Backend is `analytics` and Dashboard is `app`.
2. Install the `icp` CLI and link it to your console sign-in, as in [Path 2](#path-2-the-icp-cli).
3. Go to the folder where you want to keep the `analytics` folder.
4. Download the new bundle, make the `analytics` folder, unpack the bundle there and go into it:

   ```sh
   curl -fsSLO https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/cloud-engine-analytics.icp
   mkdir analytics && tar -xzf cloud-engine-analytics.icp -C analytics
   cd analytics
   ```

5. In the `analytics` folder, write the ID file with your two IDs:

   ```sh
   mkdir -p .icp/data/mappings
   printf '{"analytics":"%s","app":"%s"}\n' '<analytics-id>' '<app-id>' > .icp/data/mappings/ic.ids.json
   ```

6. In the same folder, deploy:

   ```sh
   icp deploy -e ic
   ```

#### Upgrade a source build

To upgrade a source build, run this from the repo folder:

```sh
git fetch --tags
git checkout "$(git tag --list 'v*' --sort=-v:refname | head -n 1)"
icp deploy -e ic
```

### Build from the source

The second path builds the app yourself. You need git, Node.js 24 or later (with npm; the landing build runs `build.ts` directly), the icp CLI, mops and ic-wasm. Install the last three with `npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops`. These are the versions CI tests with. The install script checks that all of them are on your PATH.

```sh
git clone https://github.com/yhabib/cloud-engine-analytics
cd cloud-engine-analytics
git checkout "$(git tag --list 'v*' --sort=-v:refname | head -n 1)"
icp identity link web <name> --app <engine-console-host>
icp identity default <name>
bash scripts/install.sh <subnet-id>
```

`bash scripts/install.sh --engine <name>` works instead of the subnet ID. The checkout line picks the newest release tag, so you deploy a tested release and not the head of main. The script checks the tools, deploys both canisters (analytics and app), then prints the dashboard URL and the next step. The end of its output looks like this:

```text
Installed Cloud Engine Analytics.
Dashboard: https://<app-id>.icp.net
Backend: https://<analytics-id>.icp.net
Next step: open the dashboard and sign in with Internet Identity. Then enter the setup code to become the owner. This command shows it:
  icp canister logs analytics -e ic
```

If the app is already installed, the script stops and points to the upgrade command (`icp deploy -e ic`).

### Engines with the operator app record

On newer engines the engine operator holds the app record, so after the deploy you register the app with `setApp`, as shown in [Newer engines](#newer-engines) below. This applies to an install with the CLI (the release bundle and the source build). An install by upload records the app in the console.

## Cost

On a cloud engine, page views and storage cost no cycles. The engine includes computation and storage. This product adds no plan and no fee.

The canisters hold 0 cycles on an engine. This is normal.

### On a normal application subnet

This product is not made for a normal application subnet. If you deploy there, each page view is an update call that costs cycles.

A page view costs about 71 million cycles.

1 million page views cost about 71 trillion cycles (1 trillion cycles is 1 XDR). This was measured with PocketIC by `canister/pic/cost.test.mjs`. `tracker.auto.js` sends one more beacon for a page view. An engagement beacon costs about 39 million cycles. A subnet with more nodes costs more. The canisters then need a cycle balance.

## Your data: export, delete, uninstall

- **Export**: each list of the dashboard has a "Details" dialog with a "Download CSV" button. It exports that list for the range of the page. There is no full export and no built-in backup.
- **Delete the data of a site**: in `/settings/`, open the menu of the site and click "Delete all data". The site stays, and new page views count again.
- **Remove a site**: in the same menu, click "Remove site". This deletes the site with all its data, goals, funnels and viewers.
- **Uninstall**: remove the script tag from your pages, then delete the canisters "Backend" and "Dashboard" in the engine console. This deletes all data, and you cannot undo it.

An owner can also use the CLI. Run these commands in the `analytics` folder:

```sh
icp canister call -e ic analytics delete_site_data '("<your-site-id>")'
icp canister call -e ic analytics remove_site '("<your-site-id>")'
```

A controller can uninstall with the CLI, in the same folder. On an engine the canisters hold 0 cycles, so there are no cycles to recover:

```sh
icp canister delete -e ic --no-recover-cycles app
icp canister delete -e ic --no-recover-cycles analytics
```

## Supported versions

- The `icp` CLI 1.8.0. CI tests with this version.
- The current versions of Chrome, Edge, Firefox and Safari. CI tests the script in Chromium, Firefox and WebKit, and the dashboard in Chromium. The script needs a browser with ES2020.
- Only the newest release gets fixes. See [SECURITY.md](SECURITY.md).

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

## Limits and abuse

The canister stops these beacons:

- A site ID that does not exist, or an `Origin` that is not allowed for the site: 403. Nothing is counted and no update call runs.
- No `X-Real-IP`, or an empty one: 400.
- A body that does not parse, or is over 2048 bytes: 400.
- More than 30 beacons per minute from one visitor (the hash of the IP, the User-Agent and the site; only when the IP is real): 429.
- More than 3000 beacons per minute for one site: 429.

It stores no IPs, no visitor hashes of past days and no User-Agent in its rows, so forged beacons cannot leak data of real visitors.

The canister cannot stop these:

- `Origin` is only checked against the allowed list. A script outside a browser can set any `Origin`.
- `http_request_update` is a public method. Anyone can call it directly, without the gateway, with any headers, including `X-Real-IP` and `X-Country-Code`.
- A direct call can send a false `X-Real-IP` or `X-Country-Code`, so the country can be false, as the visitor hash can.
- Through the gateway, the source of `ic-gateway` replaces a client-sent `X-Real-IP` with the IP it sees, unless the sender is a trusted network. This is read from source only. It is not confirmed on the live gateway, so do not rely on it.

So one script with random `X-Real-IP` values can use the whole 3000-per-minute budget of a site. Real visitors of that site then get 429, and their page views are not counted for that minute. Forged beacons also count as page views and visitors, and can fill the daily caps: 100000 visitors per site per day, 3000000 pairs of a visitor and a key per site per day, 500000 raw-hit rows per site per day, 1000 keys per list per day (more count as "(other)"), and 20000 live visitors per site.

The caps are per site and day, not for the whole canister. So a stranger who sends forged beacons at the site limit, to several sites or over many days, can fill the memory. The canister then answers 503 to the beacons of all sites (see [Memory](#memory)). The visitor hashes go at the local midnight of each site, but the daily stats and the raw-hit rows stay for their retention. An owner can delete the data of a site with `delete_site_data`, also while the canister answers 503.

What you can do:

- Treat the counts as only as good as the beacons. A spike of new visitors from one site can be forged.
- An owner can delete the stored data of a site with `delete_site_data(site)`. It deletes every stored day of the site.

There is no filter for forged beacons yet.

## What the canister stores

The canister stores daily aggregates per site, and one small row for each accepted page view and custom event of the last 90 days. It never stores IPs or visitor hashes of past days. At the local midnight of each site, the canister resets that site: it drops the salt, the visitor hashes, the session state, the live visitors and the link between each visitor hash and its visitor number. The number stays in the rows of that day. The reset does not touch other sites. A timer runs at the earliest next local midnight of all sites, even when no beacon arrives, and is armed again after an upgrade and after `set_site_time_zone`. The first beacon of a new local day also runs the reset. The session state of each site is one entry of a map, so the reset costs the same for a quiet and for a busy site (`canister/bench/site-reset-sites.bench.mo`). The timer first arms the next midnight and then resets each site in its own message, so a failed reset of one site does not stop the others or the timer. In a second message for each site it drops the days past the retention. A zone change also resets the site. A site with no zone is in UTC, so its reset is at 00:00 UTC. Days, the visitor cap, events, durations, rejects and the retention (396 days, 90 for raw-hit rows) count in days of the site.

A row holds the minute since the local midnight of the site; one integer id for each of path, referrer, `utm_source`, `utm_medium`, `utm_campaign`, `ref`, device, browser, OS, language, time zone, country, event name and event value; and a visitor number and a session number, both counted from 1 on that site and day. The ids point to lookup tables of the block of that site and day (text key to id). Raw-hit blocks written before the country was stored have the country "(none)". A row never holds the visitor hash, the IP or the User-Agent. A block is one site and one local day, so it has 23 to 25 hours. Rows are kept 90 days. A site stores at most 500000 rows for each day of the site. Over that, the aggregates still count the hit, no row is stored, and the day is marked `full`. A row takes about 35 bytes of heap (measured for 1 million rows with `mops bench` and `canister/bench/hits-size.bench.mo`). Only an owner can call `raw_hit_days(site)`, a query that returns `day`, `rows` and `full` for each kept day of the site. `delete_site_data` and `remove_site` delete the rows of the site. `filtered_stats` reads them (see "Filtered stats" under "Stats").

The canister also stores, for each site and day, the daily page views, sessions and visitors per country (the 2-letter code, or "(none)"). Custom events do not count. A page view over the visitor cap counts as a view only. The counts are kept 396 days, and `delete_site_data` and `remove_site` delete them.

Event properties live only with the raw-hit blocks for 90 days. The daily aggregates and monthly rollups hold no properties. Each version-2 block has a table of up to 32 property names. Once the name table is full, properties with new names are dropped. Each name has its own value table with up to 1000 distinct values, with further values stored under `(other)`. A side list keyed by site and day stores integer ids for the hit row, property name and property value. It expires with the block. Older version-1 blocks have no properties. The benchmark in `canister/bench/hit-props-size.bench.mo` measured 4.98 heap bytes per property for the side list with 1,000,000 properties. Both `delete_site_data` and `remove_site` delete the site's properties.

Revenue of a custom event row is stored as an amount in thousandths and a currency id in a side list of the raw-hit block (version-3 blocks, with up to 1000 distinct currencies per block; further currencies are not stored), only for rows that have valid revenue. It is kept and deleted with the block (90 days, and removed by `delete_site_data` and `remove_site`); older blocks have no revenue. The canister stores only an amount and a currency, never payment data.

For each day of the site it counts page views, sessions and unique visitors, in total and by:

- path
- referrer host
- UTM source
- UTM medium
- UTM campaign
- ref
- device class
- browser
- OS
- language
- time zone
- country

A path that ends with `/index.html` is counted as the path of its folder (`/docs/index.html` counts as `/docs/`), for beacons received after this change; days stored before keep their paths. The tracker cuts it too, before it joins a hash route (`/index.html#/about` counts as `/about`) and before it matches the path patterns, and a route change between the two paths is not a new page view.

A site can have path patterns, so that IDs and principals stay out of the stored keys and out of the 1000-key cap of a day. A pattern is a path with at least one parameter, for example `/proposal/:id` or `/user/:principal/posts/:post`.

- A pattern has 2 to 200 characters, starts with `/` and does not end with `/`. Its segments (the text between the `/`) are never empty. A segment is a parameter (`:` followed by 1 to 32 characters of `A-Z`, `a-z`, `0-9` and `_`) or a literal (any text that does not start with `:` and has none of `?`, `#`, `,`, space, tab or a line break). At least one segment is a parameter.
- A path matches a pattern when it has the same number of segments, every literal is equal (case-sensitive, no decoding) and every parameter faces a non-empty segment. One trailing `/` of the path is ignored. The path is stored as the pattern text, so `/proposal/123` and `/proposal/456` both count as `/proposal/:id`.
- The first pattern of the list that matches wins. A path that matches none is stored unchanged, and a grouped path such as `/proposal/:id` matches itself again.
- The patterns are applied before storage, to the beacons received after they are set, after the path is normalized (query and hash cut, `/index.html` folded). Days stored before keep their raw paths.
- A site has at most 50 patterns.

Each day also counts bounces. A bounce is a session with exactly one page view, with the same session rule as sessions (below). The only extra state is, for the current day, which sessions have had one page view so far. It uses the same visitor hash as the session state and is dropped at the end of the day like it.

Each day also counts, per path, the exits (sessions whose last page view was on that path) and the bounces whose single page view was on that path. The extra state is, for the current day, the last path of each visitor, keyed by the same visitor hash and dropped at the local midnight of the site like the session state. On the day of the upgrade that adds this, the per-page counts of sessions begun before the upgrade are approximate.

Custom events keep a count and unique visitors per name and day of the site. A visitor is counted for an event only if they also sent a page view to that site the same day of the site; events stored before this version keep their count with 0 visitors, and the month of the upgrade has partial event visitors. When a beacon has a value, the key is `name:value` instead, each part cut to 64 characters. The cap of 1000 keys per day, and per month rollup, is the same, so values must come from a small fixed set.

One site counts at most 100000 distinct visitors per day of the site. After that, page views of new visitors are still counted, but not as new visitors or sessions.

To count the visitors of a key (a path, a referrer, an event and so on), the canister keeps the pairs of a visitor hash and a key of the current day. One site keeps at most 3000000 pairs per day of the site. A visitor with one page view uses 13 pairs. After that, a page view or an event with a new pair still counts in the views and sessions of the key, but not in its visitors. The total visitors of the day are not affected.

The body of a beacon is UTF-8 text in `application/x-www-form-urlencoded` form, at most 2048 bytes. The keys are `n` (event name, empty or `pageview` for a page view), `p` (path), `r` (referrer origin, e.g. https://news.ycombinator.com), `u` (`utm_source`), `m` (`utm_medium`), `c` (`utm_campaign`), `f` (`ref`), `l` (browser language) and `z` (IANA time zone), plus the optional `v` (event value, ignored on page views), `a` and `q` (revenue amount and currency, ignored on page views) and `k.<name>` keys for custom event properties. The canister also accepts a full referrer URL and stores only its host, up to 100 characters. Unknown keys are ignored. A body that does not parse gets a 400.

Device class, browser and OS come from the `User-Agent` header.

A session ends after 30 minutes without a page view. Daily visitors are summed over a range, so a visitor seen on three days counts three times. A visitor is the hash of the IP, the User-Agent and the site, so a browser whose IP changes between two page views (a mobile network, a VPN, or a relay service that changes the address) counts as a new visitor with a new session, and each such session has one page view (a bounce). A redirect that a router makes with `history.replaceState` is not a page view.

The canister stores the sum of session durations in seconds for each site and day of the site. The reset drops sums outside the 396-day retention window. Both `delete_site_data` and `remove_site` delete the site's sums. Counting starts with the upgrade that adds visit duration. Earlier days and days without page views have no duration row. On the upgrade day only page views recorded after the upgrade add to the sum.

For each site, day of the site and path the canister also stores the sums of the engagement beacons: `seconds` (sum of `e`), `depth` (sum of `d`) and `count` (the number of beacons with `i=1`). Paths are the keys of that day's `path` map. The reset drops the days outside the 396-day retention window, and `delete_site_data` and `remove_site` delete the sums of the site. Counting starts with the upgrade that adds it; earlier days have no sums.

The canister keeps 13 months (396 days). Older days are dropped.

Besides the days, the canister keeps one rollup of each UTC calendar month per site. A rollup is built from closed days. A day is rolled up once every site has passed it. A rollup keeps at most 1000 keys in each dimension and in the events. Further keys count as "(other)". Rollups end with the retention, like the days.

For the dashboard, the canister also keeps a total for each UTC hour of the last 192 hours (8 days) per site: only counts, no visitor hashes. The hour number is the Unix time in hours (UTC), and hour `h` belongs to UTC day `floor(h / 24)`. In each hour:

- views are the page views of that hour;
- sessions are the sessions that started in that hour;
- visitors are the visitors at their first page view of the local day of the site. For a site not in UTC, the hours of a UTC day do not add up to the visitors of a day;
- bounces are the sessions that started in that hour and have exactly one page view so far. A second page view removes the bounce from the hour where the session started, even if that is an earlier hour (and does nothing if that hour was already dropped).

A page view over the visitor cap counts as a view only. Custom events are not counted. An hour `h` is kept while `h + 192` is greater than the current hour; older hours are dropped by the next page view of the site and are never returned. The hourly totals start empty after the upgrade that adds them: they are not rebuilt from the daily data.

The asset canister of the platform adds one technical cookie, `ic_env`, to the HTML pages of the dashboard and of the landing page. It holds the public key of the network and canister IDs, the same for each visitor. The dashboard reads it to find its backend canister. The script and the beacon set no cookie and read none, so your own pages get none from the analytics.

## Countries from IP

Each beacon takes the country from the `X-Country-Code` header. The ICP gateway (`ic-gateway` v0.7.7 and later) sets this header from its own GeoIP lookup of the client IP, and removes a value that the client sends. The canister uses the header only when it is 2 letters in A to Z and not "ZZ". Otherwise the key is "(none)". The canister never stores, logs or puts the IP in an error text.

Earlier builds had their own IP-to-country table (`geo_begin`, `geo_chunk`, `geo_commit`, `geo_info`). An upgrade empties that table and frees its memory.

## API guide for AI agents

`get_api_doc()` is a query that returns a markdown guide to this API, at most 6000 bytes: the access rule, the day and hour numbers, the read-only queries, the filters, the limits and the calls that change data. Each caller can call it, also the anonymous caller. The text is a constant (`canister/src/ApiDoc.mo`). It holds no data of a site and gives no access.

## Stats

`stats(site, from, to)` returns the aggregates of a site for the days `from` to `to`, both included. Days are the day numbers of the site: its local days from the zone change on. Days stored before the change stay UTC days, and a site with no zone is in UTC. "Today" in the clamp is the day of the site. A caller who is not an owner and not a viewer of the site gets `err` with "not authorized" for a private site, and every caller gets the same `err` for a site that does not exist, so the answer does not reveal which site IDs exist. This check runs before the range check. It then returns `err` with "invalid range" if `from` is greater than `to`. Days older than the retention are not returned. Every method that can fail returns `variant { ok: ...; err: text }` (`variant { ok; err: text }` for a method that returns nothing), so a caller reads `ok` or `err` and the call does not trap. Each Result type has its own name in `canister/analytics.did` (`UnitResult`, `StatsResult`, `FilteredStatsResult`, `PrincipalsResult`, `HourRowsResult`, `SiteHoursResult`, `SiteInfosResult`, `NatResult`, `RawHitDaysResult`, `RealtimeResult`, `ResourcesResult`), so adding a method does not rename the others.

`total` and each row of `days` have `bounces`. The bounce rate is bounces divided by sessions. The rows of `paths`, `referrers` and the other lists still have no bounces; only `pages` and `exitPages` do.

`durations` returns rows `{ day; seconds }` in ascending day order, one for each day in the same clamped range as `days` that has a duration sum. A session's duration runs from its first to its last page view in whole seconds. A session with one page view contributes 0, and a day with a sum of 0 still has a row. A session ends after 30 minutes without a page view or at the local midnight of the site. The last page of a visit counts for 0 seconds because the time spent on it is unknown, the first page view after the local midnight starts a new session on the new day, and days before the upgrade that added visit duration have no row. Average visit duration is the sum of `seconds` divided by the sum of `sessions` from `days` for the same days.

`pages` and `exitPages` have rows `{ key; views; sessions; exits; bounces }`, one per path key of the `paths` list of the range (a capped path is under "(other)"). `views` and `sessions` are the counts of the path; `exits` are the sessions whose last page view was on that path, and `bounces` the sessions with exactly one page view, on that path; both are 0 when the path has none. `pages` is sorted by views descending, then key ascending. `exitPages` has only the rows with exits above 0, sorted by exits descending, then key ascending. Each has at most 100 rows. The bounce rate of a page is its bounces divided by its sessions, the sessions whose first page view was on that path; a page with 0 sessions has no rate.

The bounce count is correct from the first full day of the site after the canister was upgraded to the version that counts bounces. Days before that give 0 bounces. The day of that upgrade gives too few, because sessions that began before the upgrade are not counted as bounces.

`rejected` is the number of beacons for the site that received HTTP 429 because of the visitor limit, on the days of the site in the requested range, within the retention window. It misses most of the beacons over the site limit: the query call refuses them, and a query cannot store a count. Days before the upgrade that starts counting 429 answers contribute 0.

`engagement` has one row `{ key; seconds; depth; count }` for each row of `pages` that has engagement data in the range, in the order of `pages`; a page without data has no row. Average time on page is `seconds` divided by `count`, and average scroll depth is `depth` divided by `count`, in percent. Only `tracker.auto.js` sends the engagement beacon, so the list is empty for a site that uses `tracker.js`. `filtered_stats` does not return it.

`events` has one row per event name, the 100 with the most events: `name`, `count` (the number of times the event happened) and `visitors` (the distinct visitors of the event per day, summed over the range like the other visitor numbers).

`eventDays` is the per-day series: rows `{ day; name; count; visitors }` for the first 10 events of `events`, only for days on which the event happened, ascending by day and then by name.

The rate of an event is its visitors divided by the visitors of the same day (`days`) or of the range (`total.visitors`). It is absent when the event has 0 visitors (counts stored before event visitors were counted) or the day or range has no visitors. In a range that includes days before the upgrade, the rate counts only the event visitors since then.

`countries` has rows like `timeZones`, with the same sort: the daily page views, sessions and visitors per country key. Custom events do not count.

The stats of a range read the rollup of each month whose closed days are all in the range, and the stored days for the rest.

`canister/bench/stats-year.bench.mo` measures the stats of a full year for one site with 1000 keys in each list every day, and 250 countries each day. CI runs it with `mops bench` and fails above 2 billion instructions. Each day also has 1000 per-page counts. It measures about 0.72 billion instructions with the month rollups and about 6.0 billion without them, which is over the 5 billion limit of a query.

An owner can always call it. A viewer of the site can call it. Anyone can call it for a public site.

`delete_site_data(site)` deletes every stored day of a site. Only an owner can call it. It keeps the site and its public flag.

### Filtered stats

`filtered_stats(site, from, to, filters, recut)` is a query that counts the raw rows of the last 90 days, kept only to answer filters. `filters` is a list of `{ dimension; keys; op }`. `dimension` accepts the standard names `path`, `entryPage`, `referrer`, `utmSource`, `utmMedium`, `utmCampaign`, `ref`, `device`, `browser`, `os`, `language`, `timeZone`, `country`, `event` and `goal`, or `prop:<name>` for a custom event property. Dimensions are case-sensitive, and `keys` holds 1 to 64 texts. A dimension occurs at most once, whatever its `op`. An empty list is valid and filters nothing. The result has the fields of `stats` (`total`, `days`, `durations`, the 12 dimension lists (with `countries`), `events`, `pages`, `exitPages`; no `eventDays` and no `rejected`) and also `firstDay`, `partial` and `hours`. `from` and `to` are returned as given. `firstDay` and the read range are days of the site. `recut` is an optional `bool`, the last argument. A caller that does not send it (or sends null or false) gets the result as before.

With `recut` true, the canister groups the rows by the local day of the current zone of the site (no zone means offset 0) from their exact time, the block start plus the minute of the row (`block.start + minute * 60`), and not by the day of their block. `from`, `to`, `days`, `durations` and `firstDay` are then days of the current zone; `from` and `to` are returned as given. `firstDay` is the first day of the current zone that starts at or after the start of the oldest kept block of the site (absent when the site has no block), and the read range is `max(from, firstDay)` to `min(to, today)`. `hours` is unchanged: it is the `hours` of the same call without `recut`. The errors and the row limit are the same: "invalid filter", and "range too large for a filter" when the blocks read hold more than `Hits.maxScanRows` rows, before any row is read. The limit counts every block read, which can include a block at each edge of the range. `partial` is true when a block read is `full`.

The counting rule: a visitor number and a session number are valid only inside one block, so with `recut` each new day counts the distinct pairs of block and visitor number (and of block and session). A visitor whose block is cut in two new days counts in both days. A bounce stays a session with exactly one page view in its whole block.

`op` is `opt variant { is; isNot; contains }`. A missing `op` (a caller that does not send the field, or sends null) means `is`, as before. For the row dimensions (`path`, `entryPage`, `referrer`, `utmSource`, `utmMedium`, `utmCampaign`, `ref`, `device`, `browser`, `os`, `language`, `timeZone` and `country`):

- `is`: the key of the row is one of the keys of the filter; a key that the lookup table of a day does not hold matches no row of that day.
- `isNot`: the key of the row is none of the keys; a key that a day does not hold excludes nothing.
- `contains`: the key of the row, lowercased, contains at least one key, lowercased, as a substring. For `country` the key text is the stored code (for example "DE", or "(none)").

The `entryPage` dimension: the key of a row is the path of the first page view of its session (the same visitor and session number, on that day). A row with visitor number 0 has no session, so no entry page: it does not match `entryPage` with `is` or `contains`, and it matches `entryPage` with `isNot`.

For the session dimensions (`event`, `goal` and `prop:<name>`, described below):

- `is`: the session holds a matching row (the rule below).
- `isNot`: the session holds no matching row; a row with visitor number 0 matches.
- `contains`: the session holds an event row whose event name (not the `name:value` form) for `event`, whose goal name for `goal`, or whose property value for `prop:<name>`, contains a key, ignoring case.

With `op` `contains`, every key is 1 to 100 characters, else the filter is invalid. The same rules hold in `filtered_stats`, `funnel`, `conversions` and `event_props`.

Without `op` (or with `is`), a row matches a filter when its key in that dimension is one of the keys of the filter; a key that the lookup table of a day does not hold matches no row of that day. A row counts when it matches every filter. The `event` filter works on the session: a row matches when its visitor number is not 0 and its session (the same visitor and session number on that day) holds at least one event row whose name equals a key, or whose `name:value` equals a key (a value that is not empty; a key `name:` matches nothing). The list `events` has one row per event name, so a key `name:value` filters on the event but the row still reads `name`.

Like `event`, `prop:<name>` filters at the session level. The name must be 1 to 32 characters from `A-Z`, `a-z`, `0-9` and `_`, and the keys are stored property values. For example, `{ dimension: "prop:plan", keys: ["pro"] }` matches rows in sessions that contain an event with `plan=pro`. A row without a session cannot match a property filter. When you combine property filters, each can match a different event in the same session.

The `goal` filter also works on the session, like `event`. Its keys are goal names of the site (see "Goals"): a row matches when its visitor number is not 0 and its session (the same visitor and session number on that day) holds at least one row that matches one of the goals named by the keys. A key that is not a goal of the site is ignored, and when no key names a goal no row matches. It is combined with the other filters like them (a row must match all of them).

The call checks in this order and stops at the first failure: (1) the access rule of `stats`, `err` "not authorized", also for a site that does not exist; (2) `from` greater than `to`, "invalid range"; (3) a filter that breaks the rules above, "invalid filter"; (4) more than `Hits.maxScanRows` rows in the days of the range, "range too large for a filter", before any row is read. It never traps.

Only the raw rows of the last 90 days exist. The read range is `max(from, firstDay)` to `min(to, today)`, with `firstDay` the oldest day of the site that has rows for the site (`null` when it has none); when `from` is before `firstDay` the count starts at `firstDay`, and the dashboard reads `firstDay` to tell the user. `days` has one row for each day with rows in the read range, ascending, with zero rows included. `partial` is true when a day of the read range is `full` (more than 500000 hits, so rows were dropped). `hours` has one row for each hour (24 or 48 rows) when the read range is 2 days or less, and is empty otherwise. `hours` is `day * 24 + i`, with `i` the hour since the local midnight of the site; a 25th hour of a day is counted in the last row, so the hours of a day add up to its `days` row.

The counting rules, for the matching rows of a day: a page view is a row without an event name. `views` are the matching page views. `visitors` are the distinct visitor numbers of those page views, summed over the days. `sessions` are the distinct sessions of them. `bounces` are the matching sessions that have exactly one page view in the whole day. A row with visitor number 0 (no session) counts as a view only. In a dimension list, `views` are the matching page views with the key, `visitors` as above, and `sessions` the matching sessions whose first matching page view has the key. In `events`, `count` is the matching event rows and `visitors` their distinct visitors per day, summed. `pages` has a row for each path key: its views and sessions, `exits` are the matching sessions whose last page view of the day (any, not only a matching one) has that path and matches the filters, and `bounces` the matching sessions whose single page view has that path. Sorting and the limit of 100 rows are those of `stats`. With an empty filter list `total` and `days` equal those of `stats` for the same days, and so do the lists, except that `events` gives the event name without its value.

`durations` has one row for each day in `days`, including a sum of 0 when there are no matching sessions. Each session with a matching page view contributes the difference between the recorded minutes of its first and last page views in the whole day. The sum is returned in seconds with one-minute precision.

`Hits.maxScanRows` is 100000. The scan costs instructions in proportion to the rows and the keys of every day, and a query has 5 billion of them. `canister/bench/filtered-stats.bench.mo` builds one site with 90 days of 100000 rows in total, 1000 keys in each dimension of each day, and measures the call with a `path` filter and an `event` filter of 64 keys each: about 1.82 billion instructions. CI runs it with `mops bench` and fails above 2 billion. The `conversions` row of the same bench (the same two filters and 20 goals: 10 `#event` goals, 5 exact `#path` goals and 5 prefix goals) measures about 1.69 billion instructions, and CI fails it above the same 2 billion. The same scan with no filter, where every row matches, takes about 4.5 billion. Above 100000 rows in the days of the range the call gives "range too large for a filter"; a shorter range, which holds fewer rows, still works.

#### Event properties

`event_props(site, from, to, event, filters)` reads the last 90 days of raw hits and groups the stored properties of an event by name and value. Pass the stored event name, such as `signup`, even if the event also had a value. It accepts the same filters as `filtered_stats`, including `prop:<name>`. With filters, it counts event rows in sessions with at least one page view that matches all the filters. With an empty filter list, all rows for that event count, including those without a session.

The access rule is the same as for `stats`. Anyone can read a public site. Owners and the site's viewers can read a private site. The query returns `err` at the first failed check, in this order.

1. "not authorized" if the caller cannot read the site or the site does not exist.
2. "invalid range" if `from > to`.
3. "invalid filter" if the filter list breaks the rules above.
4. "range too large for a filter" if the days in range hold more than 100000 raw rows, checked before any row is read.

The `ok` result has `firstDay`, `partial` and `props`. As in `filtered_stats`, `firstDay` is the oldest kept raw-hit day for the site (absent if there is none), and `partial` is true when any block in the read range is full. `props` contains one `{ name; values }` group per matching property name, sorted by name ascending. Each `{ value; count; visitors }` row gives the number of matching event rows with that value and their distinct visitors per day, summed over the range. Rows without a session add zero visitors. Values sort by count descending, then by value ascending, with up to 100 values per property.

The `event_props` row in `canister/bench/filtered-stats.bench.mo` measured 1,396,058,872 instructions over 90 days and 100000 raw rows, with 8 properties per event row and the path and event filters above. CI fails the benchmark above 2 billion instructions.

### Goals

A goal is a named outcome of a site: `{ name; kind; currency }`. `kind` is `#event` with the name of a custom event, or `#path` with a path key. An `#event` goal matches the custom events with that name. A `#path` goal matches page views with that path key; a text ending in `*` matches each path key that starts with the text before the `*`. The text is stored as given. `currency` is null or three letters A to Z (for example "EUR"); when set, `conversions` sums the revenue of the goal's conversion rows whose currency matches `currency` (no currency conversion).

An owner sets the goals of a site with `set_goals(site, goals)`. It replaces the whole list (an empty list clears it) and returns `#ok`. `list_goals(site)` is a query with the access rule of `stats`; it returns the goals in the order they were set. A site has at most 20 goals. `set_goals` returns `err` with these texts, checked in this order: "not an owner" for a caller that is not an owner, "unknown site" for a missing site, "too many goals" for more than 20, then goal by goal in list order: "invalid goal name: <name>" (a name has 1 to 64 characters; characters are counted, not bytes), "duplicate goal name: <name>" (a name used earlier in the list; case-sensitive) and "invalid goal currency: <currency>". A rejected call keeps the old list. `remove_site` deletes the goals of the site; `delete_site_data` and `add_site` on an existing site keep them. The goals are kept in a stable var that starts empty on the upgrade that adds it.

`conversions(site, from, to, filters)` is a query with the access rule of `stats`: "not authorized" first, then "invalid range" when `from > to`, then the checks of `filtered_stats` ("invalid filter", and "range too large for a filter" above `Hits.maxScanRows` rows in the days of the range, before any row is read). It counts the raw rows, so it covers the last 90 days only, and `filters` are the filters of `filtered_stats` (including `goal` and the session-level `prop:<name>`). The result is `{ firstDay; partial; visitors; goals }`. `firstDay` and `partial` are those of `filtered_stats`. `visitors` are the visitors of the filtered range, equal to `total.visitors` of `filtered_stats` for the same arguments. `goals` has one row `{ name; conversions; visitors; currency; revenue; revenueCount }` for each goal of the site, in the stored order, also when its counts are 0; a site without goals gives `[]`. `currency` is the goal's currency (null for a goal without one). When `currency` is set, `revenue` is the sum (in thousandths of a unit) of the amounts of the conversion rows whose revenue currency equals `currency`, and `revenueCount` is the number of those rows (both 0 when no row has matching revenue); rows with another currency or without revenue still count as conversions, with no currency conversion. When `currency` is null, both `revenue` and `revenueCount` are null.

A session matches the filters when it holds at least one page view that `filtered_stats` counts with them; with an empty filter list every row counts, rows without a session too. For each goal, `conversions` are the rows that match the goal and are in a session that matches the filters, and `visitors` are the distinct visitor numbers of those rows within a day, summed over the days (a row without a session adds no visitor). A `#event` goal matches a custom event row with that name. A `#path` goal matches a page view row with that path key; when the key ends with `*`, a page view matches when its path key starts with the key without that last `*` (`*` alone matches every page view, `/docs/*` matches `/docs/` and `/docs/a/b`); a `*` anywhere else is a literal character. The canister resolves each goal once per day block to the path ids and event name ids it matches, so a row costs the same with 1 or 20 goals. The conversion rate is the visitors of a goal over the `visitors` of the range; the canister does not divide, the dashboard does.

### Funnels

A funnel is a named sequence of steps of a site: `{ name; steps }`. Each step is `#event` with the name of a custom event, or `#path` with a path key, and matches rows like a goal does (see "Goals"): an `#event` step matches the custom events with that name; a `#path` step matches page views with that path key, and a text ending in `*` matches each path key that starts with the text before the `*` (`*` alone matches every page view; a `*` elsewhere is literal). The step texts are stored as given. A funnel has 2 to 8 steps, a site has at most 10 funnels, and a funnel name has 1 to 64 characters and is unique in the site.

An owner sets the funnels of a site with `set_funnels(site, funnels)`. It replaces the whole list (an empty list clears it) and returns `#ok`. `set_funnels` returns `err` with these texts, checked in this order: "not an owner" for a caller that is not an owner, "unknown site" for a missing site, "too many funnels" for more than 10, then funnel by funnel in list order: "invalid funnel name: <name>" (characters are counted, not bytes), "duplicate funnel name: <name>" (a name used earlier in the list; case-sensitive) and "invalid funnel steps: <name>" (fewer than 2 or more than 8 steps). A rejected call keeps the old list. `list_funnels(site)` is a query with the access rule of `stats` ("not authorized"); it returns the funnels in the order they were set. `remove_site` deletes the funnels of the site; `delete_site_data` and `add_site` on an existing site keep them. The funnels are kept in a stable var that starts empty on the upgrade that adds it.

`funnel(site, name, from, to, filters)` is a query that counts, for the stored funnel `name`, the visitors that reach each step. It reads the raw rows, so it covers the last 90 days only. It has the access rule of `stats` and returns `err` at the first failed check, in this order: "not authorized" (also for a missing site), "invalid range" (`from > to`), "unknown funnel" (no funnel with that name in the site; names are case-sensitive), "invalid filter", and "range too large for a filter" (more than `Hits.maxScanRows` rows in the days of the range, checked before any row is read). It never traps. `filters` are those of `filtered_stats`, and `firstDay`, `partial`, "invalid filter" and the row limit are those of `filtered_stats` without `recut`.

The result is `{ firstDay; partial; visitors }`. `visitors` has one entry per step, in step order: entry i is the number of visitors that reached step i+1.

The counting rules, for each block (one site, one day):

- A step matches rows as a goal does (see "Goals"): `#event` matches a custom event row with that name, `#path` a page view row with that path key (with the `*` rule above).
- The rows of a block are read in time order (the stored order). Rows with visitor number 0 are ignored.
- Each visitor starts at 0 steps. For each row of the visitor, in order: when the visitor has reached r steps (r below the number of steps) and the row matches step r+1, the visitor has r+1. One row advances at most one step, so each step needs its own row, and a row that matches a later step before the earlier steps are reached does nothing.
- With an empty filter list every visitor (number not 0) is in the funnel. Otherwise a visitor is in the funnel in a block when at least one page view row of that visitor in that block is a row that `filtered_stats` counts with the filters (every filter matches; `event`, `goal` and `prop:<name>` work on the session, as in `filtered_stats`).
- `visitors[i]` is the sum over the blocks of the visitors in the funnel that reached at least i+1 steps.

A funnel does not cross midnight: a visitor number is valid only inside its day, so a visitor who does step 1 before midnight and step 2 after reaches only step 1 (and counts again on the new day if they start over).

The `funnel` row in `canister/bench/filtered-stats.bench.mo` (a funnel of 8 steps with the path and event filters above, over 90 days and 100000 raw rows) measures 1,194,418,570 instructions in `mops bench`. CI fails the benchmark above 2 billion instructions.

## Hourly

`hourly(site, fromHour, toHour)` returns one row (`hour`, `views`, `sessions`, `visitors`, `bounces`) for each stored hour from `fromHour` to `toHour`, both included, ascending by hour. Hour numbers are the Unix time in hours (`floor(unix ms / 3600000)`). It has the same access rule and the same `err` with "not authorized" as `stats`, checked first. It then returns `err` with "invalid range" if `fromHour` is greater than `toHour`. Hours without a page view are absent, not returned as zero rows, and so are hours older than the last 192.

## Overview

`overview(fromHour, toHour)` returns the hourly totals of every site the caller may read in one call: an entry `{ site, hours }` per site, in the order of the stored site list. An owner gets all sites. A caller who is not an owner gets the public sites (the same sites as `list_public_sites`) plus the sites they view, without duplicates; the anonymous caller gets only the public sites. It never returns `err` with "not authorized". `hours` holds the same rows `hourly` returns for that site, ascending, without hours that had no page view and without hours older than the last 192. A readable site without data in the range is still returned, with `hours = []`. It returns `err` with "invalid range" if `fromHour` is greater than `toHour`. The dashboard uses it to show all sites with one call.

## Live visitors

`live(site)` returns how many different visitors sent a page view in the last 5 minutes, counted by the daily visitor hash. Custom events do not count. The count starts again from 0 at the local midnight of the site. It has the same access rule and the same `err` with "not authorized" as `stats`.

The canister also keeps page views and visitors for each minute of the last 30 minutes, per site. Only counts are stored (no visitor hashes), minutes older than 30 are dropped, and the totals are empty after the upgrade that adds them. A visitor counts once in a minute, however many pages they view in it. Custom events do not count.

`realtime(site)` returns `{ live; minutes }`. `live` is the same number as `live(site)`. `minutes` has exactly 30 rows `{ minute; views; visitors }`, ascending, for the minutes now-29 to now (`minute` = floor(unix ms / 60000); the last row is the current, unfinished minute), with zero rows for minutes without page views. It has the same access rule and the same `err` with "not authorized" as `stats`.

For this count only, the canister keeps the visitor hashes of the last minutes, at most 20000 per site, and drops them at the local midnight of the site.

## Sites

An owner adds a site with an ID and its allowed origins using `add_site`. Calling it again with an existing ID replaces the origins of that site. `list_sites` lists the sites and `remove_site` removes one, together with its public flag, its path patterns, its goals, its viewers and all its stored data. `add_owner(p)` and `remove_owner(p)` change the owner list (the dashboard uses the setup code and invite links for this, see [Access](#access)). An owner or a controller can call them; anyone else gets `err` with "not an owner". `add_owner` rejects the anonymous principal (`err` "invalid owner") and does nothing if the principal is already an owner. `remove_owner` does nothing if the principal is not an owner, and the last owner cannot be removed (`err` "cannot remove the last owner"). An owner may remove themself. Only a controller can replace the whole list with `set_owners`; anyone else gets `err` with "only a controller can set owners". `add_site` returns `err` for an invalid ID or origin, and `list_sites`, `remove_site`, `set_site_public` ("unknown site" for a missing site) and `delete_site_data` return `err` with "not an owner" for a caller that is not an owner.

`system func inspect` rejects the admin update calls (`add_owner`, `remove_owner`, `set_owners`, `add_site`, `remove_site`, `set_site_public`, `set_path_patterns`, `set_goals`, `set_funnels`, `set_site_time_zone`, `delete_site_data`, `add_viewer`, `remove_viewer`, `create_invite` and `revoke_invite`) with "not an owner" before they run when the caller is neither an owner nor a controller. It also rejects `claim_owner` and `print_setup_code` when the canister has an owner, `accept_invite` when no invite is open, and each of the three for the anonymous caller or for an argument of more than 128 bytes. The beacon endpoint (`http_request_update`, with its beacon check) and the queries stay open.

The public query `version()` returns the release version, the `version` of `tracker/package.json` (for example `0.1.0`, without a leading `v`). The file `canister/src/Version.mo` carries it into the canister.

```sh
icp canister call -e ic analytics version '()' --query
```

An owner can mark a site public with `set_site_public`. `list_sites` shows the flag, and the stats, goals, funnels, event properties and revenue of a public site are open to every caller.

An owner sets the path patterns of a site with `set_path_patterns(site, patterns)`. It replaces the whole list (an empty list clears it) and `list_sites` shows the list as `pathPatterns`. It returns `err` with "not an owner" for a caller that is not an owner, "unknown site" for a missing site, "invalid path pattern: <pattern>" for the first invalid pattern, and "too many path patterns" when more than 50 remain after exact duplicates are dropped (the first one is kept). `add_site` on an existing site and `delete_site_data` keep the patterns; `remove_site` drops them. The rules are in "What the canister stores".

## Time zone

An owner sets an IANA time zone for each site in the settings, or with `set_site_time_zone(site, zone, offsets)`. `site_time_zone(site)` reads it, with the access rule of `stats`. A site with no zone is in UTC.

The canister has no time zone database and must not get one. The dashboard computes the UTC offsets of the zone with the browser's `Intl`, for now and the next 10 years, and sends them with the name. The rules:

- `offsets` has 1 to 48 entries `{ from; minutes }`, with `from` (Unix seconds) ascending and `minutes` from -840 to 840. The first entry is not in the future.
- The name has 1 to 64 characters.
- The `err` texts are "invalid time zone" (the name) and "invalid offsets" (the table). Other errors are "not an owner" and "unknown site".

The dashboard reads `site_time_zone` to label the days and hours of the site page, to find its today and to cut the custom range. The settings page sends a new table for the same zone when the stored one has less than 5 years left. `remove_site` deletes the zone.

From the change on, the canister cuts the days of the site in its zone, at the local midnight. Days stored before stay UTC days. A site with no zone is in UTC.

A zone change resets the site (see "What the canister stores"). The day of the site never goes back. If the new local day is lower than the current day, the site keeps its current day until the new zone passes it. The stored aggregates of days before `since` stay UTC days, but `filtered_stats` with `recut` true regroups the raw hits of the last 90 days by the days of the current zone (see "Filtered stats" under "Stats").

`site_time_zone` returns the field `since`: the first day cut in the current zone, or null for a site with no zone.

## Access

The first owner uses the setup code, and other people use invite links. [Add your site](#add-your-site) has the steps. These are the canister methods:

- `has_owner : () -> (bool) query` is true when the canister has an owner. Each caller can read it. It tells nothing more about the owners.
- `claim_owner(code)` makes the caller the first owner. It works only while the canister has no owner, and never for the anonymous caller. Each failure returns `err` "invalid setup code", also for a code that is almost correct.
- `print_setup_code()` writes the setup code to the canister log again. It answers with no part of the code. With an owner it returns `err` "invalid setup code".
- `create_invite(role)` takes `variant { owner; viewer : text }` and returns `record { id; secret; expiresAt }`. Owners only. The secret has 128 random bits from `raw_rand`, like the setup code. It returns `err` "unknown site" for a viewer invite of a missing site, and "too many open invites" when 20 are open.
- `list_invites()` returns the open invites (`id`, `role`, `createdBy`, `createdAt`, `expiresAt`, in nanoseconds) without their secrets. `revoke_invite(id)` ends one. Owners only.
- `accept_invite(secret)` gives the caller the role and ends the invite. Each failure (a wrong, used, ended or revoked secret, or the anonymous caller) returns `err` "invalid invite". A caller who has the access already keeps it, and the invite ends also then. Only the owner who made an invite can open it and keep it open: the answer then has `used = false`.

The canister writes the setup code to its log, and nothing else that is secret: an invite secret is never in the log.

## Viewers

An owner can add viewers to a site. A viewer is an Internet Identity principal that may read that site only: `stats`, `filtered_stats`, `hourly`, `live`, `realtime`, `conversions`, `funnel`, `event_props`, `list_goals`, `list_funnels`, `site_time_zone`, and that site in `overview`. A viewer cannot call `list_sites` or change anything; those calls return `err` with "not an owner". For any other site, a viewer is treated like any other caller.

- `add_viewer(site, p)` adds `p` as a viewer of `site` and returns `variant { ok; err: text }`. The checks run in this order: `err` "not an owner" for a caller that is not an owner, "unknown site" if the site does not exist, and "invalid viewer" if `p` is the anonymous principal. It returns `ok` and does nothing if `p` is already a viewer.
- `remove_viewer(site, p)` removes `p` and returns `variant { ok; err: text }`: `err` "not an owner" for a caller that is not an owner, otherwise `ok`, also if `p` is not a viewer.
- `list_viewers(site)` returns `variant { ok: vec principal; err: text }`: `err` "not an owner" for a caller that is not an owner, otherwise `ok` with the viewers of the site in the order they were added.

Only an owner can call these three methods. Any other caller, including a controller that is not an owner, gets "not an owner", and this check runs first.

`remove_site` also removes the viewers of the site. `delete_site_data` keeps them. The viewers are kept in a stable var added in this release. An upgrade keeps them and leaves the existing data unchanged.

- A site ID is 1–64 characters of `a-z`, `0-9` and `-`.
- Origins are stored lowercase without a trailing slash, as `scheme://host[:port]`.

## Tracker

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

### Outbound links and downloads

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

### Time on page and scroll depth

`tracker.auto.js` measures how long a visitor reads a page and how far down the visitor scrolls. It needs no attribute: use `tracker.auto.js` as the `src` of the script tag. `tracker.js` does not measure it. The numbers show on the Engagement tab of the Pages panel.

- Time on page is the time with the page visible and in focus. Time in another tab or another window does not count. The most for one page view is one hour.
- Scroll depth is the lowest point of the page that was in the window, in percent of the page height. A page that fits in the window has 100%.
- The script sends one beacon at most for each page view. It sends it when the visitor leaves the page, changes to another tab or goes to the next route. After that, more time on the same page view does not count. A page that was never in view sends nothing.
- The beacon holds only the path, the seconds and the depth. It has no ID and does not link two page views.
- Each beacon counts for the rate limit of 30 beacons per minute of a visitor. So a visitor has 15 page views per minute, not 30.
- A page that scrolls inside an element, not in the window, always has 100%.

The script sets no cookie and writes no `localStorage` or `sessionStorage` for this. It sends nothing where the tracker sends nothing.

### Keep your own visits out

To keep your own visits out of the statistics, run this once per browser and origin in the browser console on the site's own origin:

```js
localStorage.cea_ignore = "true";
```

The tracker then sends nothing and logs one line (`cea: ignored (cea_ignore)`) to the console. To undo it, run `localStorage.removeItem("cea_ignore")`. The tracker only reads the flag; you set it by hand.

### Test on localhost

Add `data-allow-localhost="true"` to the script tag to send from `localhost`, `*.localhost`, `127.*`, `0.0.0.0` and `::1` while you test. The localhost origin, with its port (for example `http://localhost:5173`), must be in the allowed origins of the site (add it with `add_site`, or use a separate test site), or the canister refuses the beacons. A `file://` page still sends nothing, so serve the page with a local HTTP server. Remove the attribute, or the origin, for production.

### Recipes for dapps

After a wallet or Internet Identity login succeeds:

```js
window.cea?.track("wallet_connect", "plug");
```

After an awaited canister call returns without error, with the method name as the value:

```js
window.cea?.track("canister_call_ok", "transfer");
```

The same works with the `track` of the object that `init` returns. Never send a principal, account ID, wallet address or any other user identifier as the name, value or a property. Values must come from a small fixed set, such as a wallet kind (`ii`, `plug`, `oisy`) or a method name.

## Dashboard

The dashboard is part of the app (`app/`), a static site served by the `app` canister. It needs no canister parameter: it finds the analytics canister ID from the `ANALYTICS_CANISTER_ID` set at build time, or else from the `PUBLIC_CANISTER_ID:analytics` variable of the asset canister. `?canister=<canister-id>` is an optional override accepted only in a development build (the Vite dev server and the e2e build), on every page and carried along in the links. A production build ignores it.

The footer of every page shows the app version and, once the `version` query answers, the backend version ("App 0.1.0 · Backend 0.1.0"). It shows "Backend unknown" when the query fails, and only the app version when there is no canister ID.

The Locations panel has the tabs Countries (the default), Map and Languages. The Devices panel groups browsers, systems and screens in tabs. The Pages panel has five tabs: Top pages (by visitors), Entry pages (by entries), Exit pages (by exits), Bounce rate (per page) and Engagement (time on page and scroll depth per page).

On the Engagement tab, time on page is the average engaged time of a page view on that page: the engaged seconds sent by the engagement beacon, summed, divided by the number of page views that sent a beacon (`seconds / count` of the `engagement` list of `stats`), shown like `1m 32s`. Scroll depth is the average of how far down the page those page views scrolled, in percent (`depth / count`), at most 100%. A page with no beacon page view in the range (`count` 0) shows no value. Pages are listed by views.

The tab shows only when the range has engagement data. `tracker.auto.js` sends that data (see [Time on page and scroll depth](#time-on-page-and-scroll-depth)), so the tab does not show for a site that uses `tracker.js`. Each engagement beacon is one more update call. With a filter set the tab is hidden (`filtered_stats` has no engagement data) and the panel shows Top pages. In Realtime it shows today, like the other lists. The Details dialog and its CSV have both values: the columns `Page`, `Time on page` and `Scroll depth (%)`, and in the CSV `Page,Time on page (s),Scroll depth (%)` with whole seconds, a whole number, and empty cells for a page with `count` 0.

The build writes `app/dist/_redirects`, which rewrites `/sites`, `/sites/` and `/sites/*` to `index.html` with status 200. The URL stays the same until the dashboard opens the corresponding route below. The build also writes `app/dist/404.html`, which the canister shows for an unknown path.

Routes:

- `/` is a list of the sites, one row for each site. With four sites or more, a search field (press `/` to focus it) filters by site ID, and buttons sort by Most visitors, Biggest change or Name. Owners get an Add site button that opens the add-site form of `/settings/`. A line above the list gives the number of sites and all visitors of the last 24 hours. Each row shows the visitors per hour and the visitors of the last 24 hours, the change against the 24 hours before, and the page views; the whole page loads with one `overview` call. A signed-out visitor sees the public sites and a Sign in button. A signed-in viewer sees the sites they may read and the public sites, with no Add site button; a signed-in user who can read no site is asked for the setup code (while there is no owner) or told to ask an owner for an invite link. With no site, an owner still sees the form to create the first one, and a signed-out visitor a note that there are none. The memory of the backend is in `/settings/`.
- `/site/?id=<site-id>&range=<realtime|today|yesterday|7d|30d|mtd|12m>&metric=<visitors|views|sessions|views-per-session|bounce-rate|visit-duration>` shows one site. `range` defaults to `30d` and `metric` to `visitors`; a value that is not valid falls back to the default. `range=custom&from=<YYYY-MM-DD>&to=<YYYY-MM-DD>` shows a custom range of days: both are needed and `from` must not be after `to`, otherwise the range falls back to the default. `tz=utc` labels the hours of Today and Yesterday in UTC; the default is the time zone of the site, and any other value means the site zone. Changing the site, range or metric updates the address too. Filters add the parameters `f.<dimension>` (see below).
- `/settings/` is where owners manage sites and their viewers.
- The dashboard opens the list at `/` for `/sites` and `/sites/`, and opens `/site/?id=<site-id>` for `/sites/<site-id>`. An `id` or `site` query parameter on a legacy link can also open a site. The dashboard keeps the other query parameters.
- Unknown paths show a page that links to `/`.

On day ranges (Last 7 days, Last 30 days, Month to date) and the metrics visitors, page views and sessions, a dot marks a day that is at least twice the median of the same weekday of the site over the stored days (at least 5 more, and at least 3 other such days stored). Hovering or tapping that bar shows the top source (referrer) and top page of that day, read with `stats(site, day, day)`. The dashboard loads the stored days once per site page for this.

The control row has the periods Today, Yesterday, 7 days, 30 days, This month, 12 months and Custom. Their keys are D, E, W, T, M, L and U, and R opens Realtime. The keys 1 to 6 pick the metric. Under 900 px the period is one menu button.

The chart is a line of straight segments in the data colour, with an area below it that fades out. The segment to the bucket that still fills is dotted. The compared period is a thin line with no area, and it does not show when that period has no data. A missing value is a gap in the line, not a zero. If the data of a site fills less than half of the range, the chart starts at the first stored day and says "Data since <date>" above the line. A range of months with data in one month only shows that month by day. One point sits in the middle, above its label. With 6 points or fewer, each point has a dot, and a point that stands alone is a dot. The pointer or the arrow keys read one column: a vertical guide, a dot on the line and the tip. On a day range with no filter, the days before the first stored day of the site have no line, and a quiet label on the zero line says "No data before <date>". Today and Yesterday show the 23 to 25 hours of the local day of the site (24 on a normal day), labeled every 6 hours in the zone of the site, or in UTC with the switch "Hours in UTC" (`tz=utc`). Two notes sit behind the info button in the foot of the chart: the first says which zone the hours and days are in ("Hours and days are in <zone>.", "Hours are in UTC. Days are in <zone>." or "Days are in <zone>."), and the second, "Days before <date> are in UTC.", shows when the shown range starts before the first day cut in the zone (`since`) and the zone has an offset other than 0. When the range starts before `since` but at or after the first day of the raw hits (the last 90 days), the page reads `filtered_stats` with `recut` true (with the filters of the page, or none), shows those days in the zone of the site and hides "Days before <date> are in UTC."; visitors and sessions then follow the counting rule of `recut` (see "Filtered stats"), and the Engagement tab and the spike dots are hidden as with a filter. A range that starts before the first day of the raw hits keeps `stats` and the line. The choice "your time zone" (the browser zone) is gone. The site list at `/` stays on the last 24 hours. Realtime shows 30 minute bars of page views, refreshed every 30 seconds; its lists show all of today, as the page says below them.

A switch above the chart picks "Over time" or "By hour" (`view=hours` in the address). "By hour" replaces the line with a grid of the last 7 days of the site (today is the last row) and the 24 hours of the zone of the site. Each cell holds the visitors of one hour, from one `hourly` call, in 5 colour steps on a square-root scale of the largest cell. The grid does not follow the period control. The switch is hidden in Realtime and in the note view. With a filter, "By hour" is off (title "Not with a filter"), because the hourly rows have no filter.

At the right of the control row, a live count (a green dot and "N online") is refreshed every 30 seconds while the tab is visible; a click opens Realtime. In Realtime the live count stays and shows as pressed, and a click goes back to the last 30 days. In Realtime the metric tiles and the lists are labeled "Today (<zone name>)", and the chart is titled "Page views per minute, last 30 minutes".

Below the control row, one panel holds six tiles, the chart and a foot. The tiles show visitors, page views, sessions, views per session, bounce rate and visit duration. With a comparison, each tile shows the change (for example "▲ 19%"); the value before is in the tooltip of the change. When the period before has no data, the tiles show no change, and the foot says "No data in the period before." one time. The tiles keep the totals of the period while the pointer reads a day: the tip of the chart carries the day. The foot gives the change in words, the best day, the legend and an info button with the notes on the numbers. The tiles show the values for the range or the bar under the pointer, and a click on a selectable tile changes the chart metric. The bounce rate is bounces divided by sessions, shown as a percent, and a day without sessions shows no value and no bar.

The sixth tile, "Visit duration", shows the average across sessions on the days with a duration row, formatted as `47s`, `2m 05s` or `1h 03m`. It shows a dash if the range has no duration row or the covered days have no sessions. If the range includes sessions on days without duration rows as well as days with rows, a note gives the first date from which visit duration is counted. When a previous-period comparison is available, the tile marks a longer duration as favorable. Select the tile or set `metric=visit-duration` to chart the average with one bar per day in daily views and one per month in monthly views. On hour and minute charts the tile displays the range's average even while scrubbing, with no selection or duration comparison.

Filters: a click on a row of Pages (all tabs), Sources (Channels, Referrers, Source, Medium, Campaign, Ref), Locations (Countries, Languages), Devices (Browsers, Systems, Screens) or Conversions (Goals, Events) filters the whole site page to that segment. A second click in the same dimension replaces its filter. The rows are buttons that the keyboard reaches. With the IP source, a click on a country adds the filter `f.country=<code>` (the 2-letter code, for example `/site/?id=<site-id>&f.country=FR`). With the time zone source, a country stays a `timeZone` filter with all the time zones of that country (from the time zone table of `app/src/lib/countries.ts`), or the 64 with the most visitors when it has more. The filters are kept in the address, one parameter per dimension: `f.path`, `f.entryPage`, `f.referrer`, `f.utmSource`, `f.utmMedium`, `f.utmCampaign`, `f.ref`, `f.device`, `f.browser`, `f.os`, `f.language`, `f.timeZone`, `f.country`, `f.event`, `f.goal` and `f.prop.<name>` (a property of an event; the name has 1 to 32 characters `A-Z`, `a-z`, `0-9`, `_`), for example `/site/?id=<site-id>&f.path=/docs/&f.browser=Firefox`. A leading `!` means "is not" (`f.path=!/docs/`), `~` means "contains" (`f.path=~docs`), and `=` escapes a literal `!`, `~` or `=` for "is" (`f.event==!promo`). Several keys of one dimension repeat the parameter (all using the condition of the first valid value). A value that is not valid (empty, over 1000 characters, a control character, an unknown dimension) is ignored, and at most 64 keys per dimension are kept. A reload or a shared link shows the same segment. A filter bar above the metric tiles shows one chip per filter (dimension, condition and key, with a remove button) and a "Clear all" button.

Channels: the first tab of Sources groups the referrer hosts into Direct, Search, Social, AI assistants, Email and Referral. The lists of hosts are in `app/src/lib/channels.ts`; the app makes the groups, the canister does not know them. A click on a channel adds a `f.referrer` filter with the hosts of that channel that have rows (64 at most). The visitors of a channel are a sum over its hosts, so a visitor who came from two hosts counts twice. The Referrers tab shows a readable name for a known host ("X" for `t.co` and `x.com`), with the host in the title.

Share: the Share button of the control row copies the address of the view ("Copy link"), one sentence with the number and the change ("Copy summary"), or a PNG of 1200 x 630 with the sentence, the six numbers and the bars ("Copy picture", "Download picture"). The download is named `<site>-<from>-<to>.png`. The browser draws the picture on a canvas in the theme of the page, and no request leaves the page. "Copy picture" shows only when the browser can write a picture to the clipboard. The last line of the menu says "Public: anyone with this link can read." or "Private: only owners and viewers can read.", with a link to Settings for an owner. A viewer gets no such line, because the page does not know the flag.

Property tabs: the button at the start of an Events row (`Select <event>`, pressed while selected) selects that event; a second click clears it. The panel then reads `event_props` for the event name (the row key before its first `:`) and shows the tabs `Properties of <event name>`, one per property name in ascending order. Each tab lists the values by count with the times (`count`), the share of the counts and the visitors (`N visitors`). A click on a value filters the page with `f.prop.<name>=<value>` and adds its chip. The Details dialog of a tab has the columns `Value`, `Times`, `Share (%)` and `Visitors`, and downloads `<site>-prop-<name>-<from>-<to>.csv`. Like Goals, it counts the raw hits of the last 90 days: the start date ("From YYYY-MM-DD") and the 90-day notice show when the first stored day is missing or later than the range start, or on Last 12 months, and the partial notice when a day reached the row cap. Nothing shows while it loads, when the event has no properties, or in Realtime (the selection stays); an error shows as one line.

With a filter the tiles, the chart and the lists read `filtered_stats` (see "Filtered stats" under "Stats"), which counts the raw hits of the last 90 days only. A range that starts before the first stored day shows the days from that day and the notice "Filters use the last 90 days. Remove the filters to see older days."; Last 12 months always shows it. A day with more hits than the table stores shows a notice that the numbers are too low. A range with too many hits asks for a shorter range. Today and Yesterday show the filtered hours. The change against the previous period is filtered too, and is not shown when the previous period starts before the first stored day. The spike dots are hidden with a filter. Realtime does not use filters: it hides the filter bar and keeps the filters in the address. Without a filter the page reads `stats` as before.

The Conversions panel has the tabs Goals, Events, Funnels and Notes. Only an owner sees Notes. A person who is not an owner sees Goals and Funnels only when the site has some.

The Goals tab lists each goal of the site in stored order with the visitors who converted, the number of conversions and the conversion rate (`goal visitors / visitors of the range`, rounded to one decimal; no rate is shown when either count is 0). For a goal with a currency, the tab also shows the total revenue and the average per conversion with revenue, formatted with the currency. It reads `conversions`, which counts the raw hits of the last 90 days: when the first stored day is missing or later than the range start, or on Last 12 months, the tab shows the start date ("From YYYY-MM-DD") and the 90-day notice, plus the partial notice if a day reached the row cap. When a site has no goals, owners see "No goals yet." with a link to add one in `/settings/#goals-<site-id>`. The tab is hidden in Realtime. Its Details dialog lists the goals and downloads them as `<site>-goals-<from>-<to>.csv`. Clicking a goal filters the page with `f.goal=<name>`, so the tiles, chart and lists (including the Sources panel) show only the sessions that converted and which sources bring conversions.

On the Funnels tab, a Funnel menu picks one funnel of the site (in stored order), and the choice is kept in the address as `funnel=<name>`, after the other parameters, for example `/site/?id=<site-id>&funnel=Checkout`. The first funnel shows when the parameter is missing or names no funnel. The tab shows one bar per step with the visitors, the percent of step 1 and, from step 2 on, the drop-off from the step before, then the conversion rate (visitors of the last step over visitors of the first step, one decimal, `n/a` when step 1 has 0 visitors). It reads `funnel` with the range and the filters of the page, and counts the raw hits of the last 90 days: the start date ("From YYYY-MM-DD") and the 90-day notice show when the first stored day is missing or later than the range start, or on Last 12 months, plus the partial notice if a day reached the row cap, and the "range too large" message shows when the filters hold too many hits. A funnel counts the steps of one day and does not cross midnight: a visitor who does step 1 before midnight and step 2 after reaches only step 1. When a site has no funnels, owners see "No funnels yet." with a link to add one in `/settings/#funnels-<site-id>`. The tab is hidden in Realtime.

Owners sign in with Internet Identity. The identity must be in the canister's owner list; if it is not, the dashboard says how to get access (see [Add your site](#add-your-site)). Public sites open without signing in.

A viewer signs in with Internet Identity and opens the sites they may read from `/`, or `/site/?id=<site-id>` directly. To get access, a person asks an owner for an invite link (see [Give access to other people](#give-access-to-other-people)). A viewer does not see the script tag for a site without data.

A signed-in user who is not an owner and cannot read any site sees the setup code step while the canister has no owner, and after that a text to ask an owner for an invite link. A site that has never received data shows the script tag with its site ID; the dashboard opens by itself when the first page view arrives (it checks every 5 seconds).

The Countries and Map tabs of the Locations panel have two sources: the countries from the IP (the `countries` list of `stats` and `filtered_stats`, from the gateway header, see [Countries from IP](#countries-from-ip)), and the approximate countries from the browser time zone (the table of `app/src/lib/countries.ts`). They use the IP countries when these give the country of half of the visitors of the range or more, and fall back to the time zones otherwise; the two sources are never mixed in one range. The "(none)" row is not in the list and has no place on the map. With the IP source, when some visitors have no country, the Countries tab says "Countries are known for X of Y visitors." under the list. The Details dialog keeps the "(none)" row as "Unknown". The panel has no note on the source of the countries.

## Settings

Open `/settings/` on the app (the dashboard header links to it). Only owners can use it: sign in with Internet Identity, and if the identity is not an owner the page says how to get access.

It manages the canister's sites and their allowed origins, whether a site is public or private, deleting the stored data of a site, and the list of owners. The path patterns of a site are edited there too, in a textarea with one pattern per line.

The Goals section lists the goals of a site and lets an owner add or remove them. Pick a site, then use the form to add a Custom event goal (an event name) or a Page path goal (a path; a path ending in `*` matches every page starting with the text before it, such as `/docs/*`, and `*` matches every page). Before sending, the browser checks the 20-goal limit per site, that the name has 1 to 64 characters and is not already used on the site (case-sensitive), that the event name or path is not empty, and that a path starts with `/` or is `*`. A path that ends with `/index.html` is saved as the path of its folder, because page views are stored that way. Opening `/settings/#goals-<site-id>` selects that site and scrolls the section into view.

The Funnels section lists the funnels of a site and lets an owner add or remove them. Pick a site to see its funnels in stored order, each with its steps. The form takes a name and 2 to 8 steps; each step is a Custom event (an event name) or a Page path (a path ending in `*` matches every page starting with the text before it, such as `/docs/*`, and `*` matches every page). The buttons add, remove and reorder the steps, and Remove deletes a funnel. Before sending, the browser checks the 10-funnel limit per site, that the name has 1 to 64 characters and is not already used on the site (case-sensitive), that there are 2 to 8 steps, that no step is empty, and that a path starts with `/` or is `*`. A path that ends with `/index.html` is saved as the path of its folder. A failed call shows the error text of the canister. Opening `/settings/#funnels-<site-id>` selects that site and scrolls the section into view.

The Access section gives access and shows who has it. "Invite a person" makes an invite link, and "Open invites" lists the open links. "People" lists the owners and the viewers of each site, each with "Remove". With more than 10 sites, pick a site to see its viewers. "Add by principal" adds an owner or a viewer for a person who sent a principal. A viewer cannot use `/settings/`.

The Canister section shows the memory reserved (with its share of the limit), the memory limit and the backend version, and the cycle balance when it is above 0. See [Memory](#memory).

### Signing in on the app's origin

Internet Identity gives a different principal on each origin. The principal on the app's origin is not the one you had on the landing page's origin (`https://<landing-canister-id>.icp.net`), so an existing owner is not an owner there yet. An owner makes an invite link in Settings, and you accept it on the app's origin. A controller of the analytics canister can also run this once (the account menu of the app shows the principal):

```sh
icp canister call -n ic <backend-id> add_owner '(principal "<principal shown by the app>")'
```

## Layout

- `canister/`: the Motoko analytics canister (the backend).
- `canister/pic/`: the PocketIC tests of the whole canister, run in CI by `scripts/ci/pocketic.sh` with `npm ci && npm test` in that folder.
- `app/`: the dashboard (`/` and `/site/`), the settings (`/settings/`), the 404 page and the tracker (`/tracker.js`). It is Preact + Vite + TypeScript (strict): `src/<page>/` for the pages, `src/components/` for what several pages share, `src/lib/` for pure logic with a Vitest test next to each file. Its checks are `tsc --noEmit`, Biome, the Vitest unit tests, the Playwright e2e specs (`scripts/ci/app-e2e.sh`) and the size check (`scripts/ci/app-size.sh`).
- `landing/`: the product site, only `/` and `/docs`. Its old `/dashboard.html` and `/settings.html` redirect to the app.
- `tracker/`: the tracking script (about 1.6 kB gzipped).
- `shared/`: code, styles and fonts that the app and the landing both use.
- `package.json`: the root of the npm workspaces (`shared`, `tracker`, `app`, `landing`), with one `package-lock.json`.
- `scripts/`: `ci.sh` runs every `scripts/ci/*.sh`, the checks for all parts, on each pull request. `--only a,b` runs only the named checks, and `--except a,b` runs each check but the named ones; a new check runs in the `rest` job of CI by itself. `scripts/ci/shell.sh` runs `shellcheck -x` on every `scripts/**/*.sh`, so each new shell script must pass it. `unchanged.sh` tells a check if its input is the same as on main, so that it can skip a slow step. `deploy.sh` is our production deploy of all three canisters. `install.sh` is the one-command install of the app on an engine, and `install-test.sh` its tests. `scripts/ci/node.sh` runs `npm ci` and `npm run check` once in the repo root; run `npm run coverage` in `landing/` to see test coverage locally.
- `scripts/ci/tracker-pack.sh`: checks the npm tarball of the tracker (files, LICENSE, metadata, self-contained types).
- `scripts/release.sh`: builds the WASMs, the checksums and the notes of a release.
- `CHANGELOG.md`: what changed in each release.

## Development

JS, TS, CSS and JSON files are formatted with Biome (`biome.json` in the repo root). Run `npm ci && npm run format` in the repo root before a commit. CI (`scripts/ci/format.sh`) fails on unformatted files. HTML and Motoko are not formatted.

Run `npm ci` once in the repo root, then `npm run check` builds and tests the tracker, shared, app and landing. `canister/pic/` has its own lock file, so run `npm ci` there before its tests.

Run `npm ci && npm run lint` from the repo root to run Biome lint on `app/`, `landing/` and `tracker/`. CI runs the same check with `scripts/ci/lint.sh`.

CI (`scripts/ci/canister.sh`) checks that the canister source is stable-compatible with `canister/stable/before.most`. This file is the stable-type signature of the released canister. A change that breaks the stored data of an installed canister fails CI before the upgrade. CI also checks that the canister can be upgraded to itself, so a `with migration` clause must be removed in the next PR before a release.

Each release updates the baseline. After a release, regenerate `canister/stable/before.most` from the released commit and commit it. The next changes are then checked against what installed canisters run. From `canister/`:

```sh
mops install
moc="$(mops toolchain bin moc)"
tmp="$(mktemp -d)"
"$moc" src/main.mo $(mops sources) --stable-types -o "$tmp/new.wasm"
cp "$tmp/new.most" stable/before.most
```

When a release adds a new stable var, the baseline must include it. Without this update, CI does not check the type of that var.

## Demo

The landing page tracks itself with the site ID `landing` and links to its public dashboard at `<app URL>/site/?id=landing`.

The landing build fills the URLs from `ANALYTICS_CANISTER_ID`, `APP_CANISTER_ID` and `LANDING_CANISTER_ID`. `%APP_URL%` becomes `https://<APP_CANISTER_ID>.icp.net`. When they are missing, the values stay empty and the tracker stays off, so CI builds send no beacons. The build also fills `%ANALYTICS_ID%` with the bare analytics canister ID (no scheme, no `.icp.net`).

One-time owner steps on the analytics canister:

```
add_site("landing", vec { "https://<landing-canister-id>.icp.net" })
set_site_public("landing", true)
```

## Where it goes

`icp deploy` in the repo root installs the app (`scripts/install.sh` runs it for a first install) as two canisters, `analytics` (from `canister/`) and `app` (from `app/`). The engine console groups them as one project, "Analytics", with the canisters "Backend" (analytics) and "Dashboard" (app). The app is the main canister and its icon is `/icon.svg`. There is no `__META_BASE_URL`, so the console opens the app's gateway URL.

The landing page is its own project, "Analytics Landing Page", and deploys from `landing/` (`cd landing && icp deploy`).

`scripts/deploy.sh` is the production deploy: it upgrades the analytics, app and landing canisters by their existing IDs (`ANALYTICS_CANISTER_ID`, `APP_CANISTER_ID`, `LANDING_CANISTER_ID`).

The analytics canister holds the data, so it is only ever upgraded, never reinstalled.

### Newer engines

On newer engines the engine operator registers the app. Call it with the canister IDs of your deploy:

```sh
icp canister call <engine-operator-id> setApp '(record { key = "cloud-engine-analytics"; name = "Analytics"; canisters = vec { record { canister_id = opt principal "<analytics-id>"; name = opt "Backend" }; record { canister_id = opt principal "<app-id>"; name = opt "Dashboard" } }; main_canister = principal "<app-id>"; base_url = "https://<app-id>.icp.net"; icon_path = "/icon.svg" })' -n ic
```

`setApp` replaces the whole record, so always pass every field and every canister. The field types here follow the console's app metadata; check them against the Candid of your engine operator, which is not in this repo.

## AI agents

The app can publish an architecture manifest of the ICP service discovery at `/.well-known/ic-architecture` (JSON with no file extension). The file names one canister, the analytics canister, and points to its `get_api_doc` query. An AI agent with an ICP connector uses it to find the canister.

The manifest is off by default. No build writes the file, and the app does not serve it, unless the operator turns it on. To turn it on, set `AGENT_MANIFEST=on` in the environment of the build of the app (for our production app: add `AGENT_MANIFEST: on` to the `env` of the deploy job in `.github/workflows/deploy.yml`). The build must also have `ANALYTICS_CANISTER_ID`. To turn it off again, remove the variable and deploy.

Read this before you turn it on: publishing the file opts the app in to ICP MCP, and it is the acceptance of the ICP MCP App Operator Terms by the operator of the app (https://internetcomputer.org/icp-mcp/app-operator-terms/).

The file gives no new access. It holds only the canister ID, which the page already shows. A private site still needs the identity of an owner or a viewer, and a public site is open as before (see "Stats").

## Security headers

The app sends a `Content-Security-Policy`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` from `app/public/_headers`. The `@dfinity/static-site` recipe reads this file. A change that loads from a new origin must add it there, or the browser blocks it. The same file sets `Cache-Control`: one year for the hashed files in `/assets/`, one week for `/fonts/`, and `no-cache` for HTML.

## Cycles

On a cloud engine the cycle balance of the canisters is 0 and stays 0. There is nothing to top up. `icp canister status analytics -e ic` shows the memory of the canister, with `Cycles: 0`.

The owner-only query `resources()` returns `variant { ok: Resources; err: text }`, where `Resources` is `{ cycles; stableMemoryBytes; memoryBytes; memoryLimitBytes; lowMemory }`. These are the cycle balance (on an engine `cycles` is 0), the IC stable memory size in bytes and the Wasm main memory size in bytes. With enhanced orthogonal persistence, the stored data lives in Wasm main memory, so `memoryBytes` grows with the data. Any caller outside the owner list, including a controller who is not an owner, gets `err` with "not an owner". The output of the call below is wrapped in `variant { ok = record { ... } }`. `memoryLimitBytes` and `lowMemory` are explained in [Memory](#memory).

```sh
icp canister call -e ic analytics resources '()'
```

A signed-in owner sees the memory in the Canister section of `/settings/`. With a balance above 0, the section also shows the cycles, for example `5.00 T cycles`. On an engine it shows no cycles.

### On a normal application subnet

A canister there needs a cycle balance. When the balance falls to the freezing threshold, the IC freezes the canister and rejects calls, and at zero it is deleted with its data. Watch the balance with `icp canister status analytics -e ic`. This product does not set a threshold.

## Memory

`memoryBytes` is the Wasm main memory. With enhanced orthogonal persistence it holds the stored data. The runtime reserves it in large steps, so it also counts free space: a new install can show 192 MiB after about 50 page views. It never shrinks, but when you delete data, the freed room inside it is reused.

`canister/canister.yaml` sets `wasm_memory_limit: 3gib` (3 GiB) and `wasm_memory_threshold: 256mib` (256 MiB). They match `memoryLimitBytes` and `memoryReserveBytes` in `canister/src/Health.mo`.

The canister guards itself: when the heap plus 256 MiB reaches the limit, each beacon gets HTTP 503 ("service unavailable") and is not stored or counted. Owner calls keep working, so you can still delete data. `resources()` shows the state: `memoryLimitBytes` is the limit and `lowMemory` is true while the guard is on. The IC also calls the canister's `lowmemory` hook, which writes one line, `low memory: <memory bytes> of <limit> bytes used`, to the canister log. Read it with `icp canister logs analytics -e ic`.

Dashboard warning: owners see a banner on each dashboard page when the memory used reaches 80 % of `memoryLimitBytes`, or while the guard is on (`lowMemory`). The banner links here.

What to do:

- Delete the data of sites you no longer need in Settings.
- Or raise the limit: change `wasm_memory_limit` in `canister/canister.yaml` and `memoryLimitBytes` in `canister/src/Health.mo` (and, if needed, the threshold and `memoryReserveBytes`), then upgrade (see [Upgrade](#upgrade)).

`icp canister settings update analytics -e ic --wasm-memory-limit <size>` alone is reset by the next deploy, and the guard does not see it.

## Releases

Each release is a git tag `vX.Y.Z`. Its version is the version of `tracker/package.json`, and `CHANGELOG.md` has a section `## X.Y.Z` for it. On each such tag the workflow `.github/workflows/release.yml` runs `scripts/release.sh`. The script builds the analytics and app WASMs and a bundle, and attaches them to the [GitHub release](https://github.com/yhabib/cloud-engine-analytics/releases), with a `SHA256SUMS` file and the changelog section as the notes.

The third file, `cloud-engine-analytics.icp` (about 2 MB), is a ready-to-deploy bundle made by `icp project bundle` (a gzipped tar archive). It holds an `icp.yaml` with pre-built steps and their SHA-256 hashes, the two WASMs and the built dashboard (with `tracker.js` and `tracker.auto.js`). `scripts/release.sh` builds it without the production canister IDs, so the dashboard finds its backend through the asset canister (see "Dashboard"). It also holds `icp_appmanifest.yaml`, which gives the engine console the name of the app and its main canister. To install from it you need only the engine console (drag and drop) or the `icp` CLI: no clone, Node.js, npm, mops or ic-wasm, and no build. The steps are in [Install the app on your engine](#install-the-app-on-your-engine), with the optional check of the download against `SHA256SUMS`.

To make a release, a maintainer:

1. Moves the entries under `## Unreleased` in `CHANGELOG.md` into a new `## X.Y.Z` section and leaves `## Unreleased` empty. `scripts/release.sh --check vX.Y.Z` fails while `## Unreleased` has entries (CI's own check sets `RELEASE_ALLOW_UNRELEASED=1`, so pull requests can keep adding entries there).
2. Sets the version in `tracker/package.json` and in the `tracker` entry of `package-lock.json`, runs `bash scripts/canister-version.sh` and commits `canister/src/Version.mo`. CI fails while that file is stale (`bash scripts/canister-version.sh --check`).
3. Merges the change to main.
4. Tags that commit with `vX.Y.Z` and pushes the tag.
5. Deploys the tagged commit, then runs `bash scripts/release.sh --live vX.Y.Z`. It checks that the live backend reports the version of the tag. Set `ANALYTICS_CANISTER_ID`, or run it where the `ic` mapping exists.

## Roadmap

[ROADMAP.md](ROADMAP.md) lists the features that are planned and not in the product yet.

## Security

Report a security problem in private. [SECURITY.md](SECURITY.md) says how.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to set up, check and propose a change. Coding agents read [AGENTS.md](AGENTS.md).

## License

This project is licensed under the Apache License, Version 2.0. See the [LICENSE](LICENSE) file for the full text.

Copyright 2026 Yusef Habib Fernandez

### Third-party

The dashboard contains these parts of other projects:

- [Preact](https://preactjs.com/): MIT
- `@icp-sdk/auth`, `@icp-sdk/core` and `@icp-sdk/signer`: Apache-2.0
- The packages that the SDK uses: `@dfinity/cbor` (Apache-2.0), `@noble/curves` and `@noble/hashes` (MIT), and `idb` (ISC)
- The world map: [Natural Earth](https://www.naturalearthdata.com/), public domain
- The brand icons: [Simple Icons](https://simpleicons.org/), CC0 1.0
- The table of time zones and countries: the IANA time zone database, public domain
