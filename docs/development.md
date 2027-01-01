# Develop and release

This file describes the folders, the checks, the demo, the deploy and the release steps of this repository. Back to the [README](../README.md).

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

## Security headers

The app sends a `Content-Security-Policy`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` from `app/public/_headers`. The `@dfinity/static-site` recipe reads this file. A change that loads from a new origin must add it there, or the browser blocks it. The same file sets `Cache-Control`: one year for the hashed files in `/assets/`, one week for `/fonts/`, and `no-cache` for HTML.

## Releases

Each release is a git tag `vX.Y.Z`. Its version is the version of `tracker/package.json`, and `CHANGELOG.md` has a section `## X.Y.Z` for it. On each such tag the workflow `.github/workflows/release.yml` runs `scripts/release.sh`. The script builds the analytics and app WASMs and a bundle, and attaches them to the [GitHub release](https://github.com/yhabib/cloud-engine-analytics/releases), with a `SHA256SUMS` file and the changelog section as the notes.

The third file, `cloud-engine-analytics.icp` (about 2 MB), is a ready-to-deploy bundle made by `icp project bundle` (a gzipped tar archive). It holds an `icp.yaml` with pre-built steps and their SHA-256 hashes, the two WASMs and the built dashboard (with `tracker.js` and `tracker.auto.js`). `scripts/release.sh` builds it without the production canister IDs, so the dashboard finds its backend through the asset canister (see [Dashboard](dashboard.md)). It also holds `icp_appmanifest.yaml`, which gives the engine console the name of the app and its main canister. To install from it you need only the engine console (drag and drop) or the `icp` CLI: no clone, Node.js, npm, mops or ic-wasm, and no build. The steps are in [Install the app on your engine](../README.md#install-the-app-on-your-engine), with the optional check of the download against `SHA256SUMS`.

To make a release, a maintainer:

1. Moves the entries under `## Unreleased` in `CHANGELOG.md` into a new `## X.Y.Z` section and leaves `## Unreleased` empty. `scripts/release.sh --check vX.Y.Z` fails while `## Unreleased` has entries (CI's own check sets `RELEASE_ALLOW_UNRELEASED=1`, so pull requests can keep adding entries there).
2. Sets the version in `tracker/package.json` and in the `tracker` entry of `package-lock.json`, runs `bash scripts/canister-version.sh` and commits `canister/src/Version.mo`. CI fails while that file is stale (`bash scripts/canister-version.sh --check`).
3. Merges the change to main.
4. Tags that commit with `vX.Y.Z` and pushes the tag.
5. Deploys the tagged commit, then runs `bash scripts/release.sh --live vX.Y.Z`. It checks that the live backend reports the version of the tag. Set `ANALYTICS_CANISTER_ID`, or run it where the `ic` mapping exists.
