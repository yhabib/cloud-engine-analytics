# cloud-engine-analytics

Privacy-first web analytics for apps on an ICP cloud engine. The data stays on the engine of the app owner.

A personal project by Yusef Habib. It is not a DFINITY product.

![The dashboard of one site in the light theme: six numbers, the chart of the last 30 days, and the lists of sources and pages. All data is sample data.](docs/screenshots/dashboard-light.png)

![The same dashboard in the dark theme.](docs/screenshots/dashboard-dark.png)

- [Product page](https://aupzl-uqaaa-aaacm-aaajq-cai.icp.net/)
- [Live dashboard](https://agjos-yaaaa-aaacm-aaakq-cai.icp.net/site/?id=landing) of the product page
- [Docs](https://aupzl-uqaaa-aaacm-aaajq-cai.icp.net/docs/)

A cloud engine is a subnet of Internet Computer nodes that runs the apps of your team as canisters. [Open Cloud](https://opencloud.org) has the details.

<a id="what-the-user-gets"></a>

## What you get

- **Traffic**: page views, sessions, unique visitors, bounce rate and visit duration. Realtime shows the last 30 minutes.
- **Pages**: top, entry and exit pages, with the bounce rate of each page.
- **Sources**: channels, referrers, UTM tags and `ref`.
- **Visitors**: countries, languages, browsers, systems and screens.
- **Events**: custom events with properties. Goals (with revenue) and funnels show the conversions.
- **The auto script**: `tracker.auto.js` adds time on page and scroll depth. It can also count outbound links and downloads.
- **Filters and export**: a click on a row filters the page. Each list has a CSV download.
- **Access**: invite links for owners, and for viewers of one site. You can make the dashboard of a site public.
- **Themes**: light and dark.
- **Privacy**: a script that sets no cookie and writes nothing to the browser. It only reads the `localStorage` key `cea_ignore`, which you can set to keep your own visits out.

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

The canister takes the country of each page view from the `X-Country-Code` header of the gateway (see [Countries from IP](docs/canister.md#countries-from-ip)). It keeps only the 2-letter code. The dashboard shows these countries when they cover half of the visitors of the range or more, and falls back to the approximate country from the browser time zone otherwise.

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

You can also [build the app from the source](docs/install.md#build-from-the-source). After an install with the CLI on a newer engine, [register the app with the engine operator](docs/install.md#newer-engines).

### Add your site

Open the dashboard URL (the "Open" button of the app in the engine console works too). Sign in with Internet Identity.

A new install has no owner. The dashboard says so, and asks for the **setup code**. The person who enters the code becomes the first owner.

1. In the engine console, open the app "Analytics", then the canister "Backend", then its "Logs" tab. After an install with the CLI, `icp canister logs analytics -e ic` shows the same log. Run it in the `analytics` folder.
2. Copy the line that starts with `Setup code:`.
3. Paste it in the dashboard and click "Become the owner".

The code works one time. After that it does not work, and an upgrade does not make a new one.

Who can read the code: each member of your engine can read the log in the engine console, not only a controller of the canister. So each member of the engine can become the first owner, until an owner exists. A person outside your engine cannot read the log. If this is not acceptable for your engine, add the first owner with the CLI ([Backup: the `icp` CLI](docs/install.md#backup-the-icp-cli)) at once after the install: the code then stops.

If the log has no line with a setup code (the log keeps only its newest 4,096 bytes), open "The log has no setup code" in the dashboard and click "Write the code again". The canister writes the same code to the log again, one time in a minute at most.

When you are an owner, add a site and its allowed origins.

#### Give access to other people

In `/settings/`, under Access, an owner clicks "Invite a person" and picks a role: owner, or viewer of one site. The dashboard shows a link one time. Send the link to the person in a private message. The person opens it, signs in with Internet Identity and clicks "Accept the invite". Nobody copies a principal.

- A link works one time, for the first person who accepts it, and it ends after 7 days.
- The list "Open invites" shows the open links with their end date. "Revoke" ends a link at once.
- The canister keeps only a hash of the secret of a link. The secret is in the part of the link after `#`, which a browser does not send to a server.
- When an owner is removed, the open links that this owner made stop. A removed owner can have made a link for themselves.
- A link never lowers access: an owner who opens a viewer link stays an owner.
- 20 links can be open at one time.

You can also add an owner or a viewer with the CLI: [Backup: the `icp` CLI](docs/install.md#backup-the-icp-cli).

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

If you built the app from the source, see [Upgrade a source build](docs/install.md#upgrade-a-source-build).

## Cost

On a cloud engine, page views and storage cost no cycles. The engine includes computation and storage. This product adds no plan and no fee.

The canisters hold 0 cycles on an engine. This is normal.

### On a normal application subnet

This product is not made for a normal application subnet. If you deploy there, each page view is an update call that costs cycles.

A page view costs about 71 million cycles.

1 million page views cost about 71 trillion cycles (1 trillion cycles is 1 XDR). This was measured with PocketIC by `canister/pic/cost.test.mjs`. `tracker.auto.js` sends one more beacon for a page view. An engagement beacon costs about 39 million cycles. A subnet with more nodes costs more. The canisters then need a cycle balance.

## Your data: export, delete, uninstall

- **Export**: the link under a list ("Details", or for example "All 12 pages" when the list has more rows than it shows) opens the full table, with a "Download CSV" button. It exports that list for the range of the page. The Funnels tab and a short list with no link have no export. There is no full export and no built-in backup.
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

## Limits

- A site counts at most 100000 visitors and stores at most 500000 raw rows for each day.
- Raw rows stay 90 days, and filters, goals and funnels read only them. Daily totals stay 396 days (13 months).
- The canister accepts 30 beacons a minute from one visitor and 3000 a minute for one site.
- There is no filter for forged beacons. A script outside a browser can send false page views.
- The memory limit is 3 GiB. Near the limit, the canister stops the count of new page views.
- You can upgrade only with the `icp` CLI. There is no full export and no built-in backup.
- The numbers are estimates. A visitor who blocks scripts is not counted.

All limits are in [Limits and abuse](docs/canister.md#limits-and-abuse) and [What the canister stores](docs/canister.md#what-the-canister-stores).

## Supported versions

- The `icp` CLI 1.8.0. CI tests with this version.
- The current versions of Chrome, Edge, Firefox and Safari. CI tests the script in Chromium, Firefox and WebKit, and the dashboard in Chromium. The script needs a browser with ES2020.
- Only the newest release gets fixes. See [SECURITY.md](SECURITY.md).

## Reference

- [docs/install.md](docs/install.md): access with the `icp` CLI, the source build, and the app record of newer engines.
- [docs/tracker.md](docs/tracker.md): the script, its options, events and revenue, and the beacon format.
- [docs/dashboard.md](docs/dashboard.md): the pages, the addresses, the filters and the settings.
- [docs/canister.md](docs/canister.md): the limits, the stored data, the methods, the access rules and the memory.
- [docs/development.md](docs/development.md): the folders, the checks, the deploy and the releases.

Older versions of the dashboard link to the headings below. Each one points to its new place.

### Tracker

The script, its options and the beacon format: [docs/tracker.md](docs/tracker.md).

### Outbound links and downloads

The automatic events of `tracker.auto.js`: [docs/tracker.md](docs/tracker.md#outbound-links-and-downloads).

### Keep your own visits out

The `cea_ignore` key: [docs/tracker.md](docs/tracker.md#keep-your-own-visits-out).

### Test on localhost

The `data-allow-localhost` attribute: [docs/tracker.md](docs/tracker.md#test-on-localhost).

### Sites

The sites, their allowed origins and their path patterns: [docs/canister.md](docs/canister.md#sites).

### Memory

What to do when the memory is low: [docs/canister.md](docs/canister.md#memory).

### Limits and abuse

What the canister stops and what it cannot stop: [docs/canister.md](docs/canister.md#limits-and-abuse).

### What the canister stores

Each stored field and how long it stays: [docs/canister.md](docs/canister.md#what-the-canister-stores).

### Countries from IP

The country header of the gateway: [docs/canister.md](docs/canister.md#countries-from-ip).

### Newer engines

The `setApp` call for the engine operator: [docs/install.md](docs/install.md#newer-engines).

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
- The font [Inter](https://rsms.me/inter/): SIL Open Font License 1.1 (`shared/fonts/OFL.txt`)
