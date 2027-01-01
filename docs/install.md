# More ways to install

This file holds the CLI access commands, the source build and the app record of newer engines. Back to the [README](../README.md).

## Backup: the `icp` CLI

`add_owner`, `set_owners` and `add_viewer` still work. A controller of the backend canister can add an owner at any time, for example when all owners lost their access. The dashboard shows this command under "Use the icp CLI" while there is no owner.

After an install with the CLI, run it from the `analytics` folder (the repo folder for the source build), with the identity that deployed (a controller). It works there because the folder has `icp.yaml` and the ID mapping:

```sh
icp canister call -e ic analytics add_owner '(principal "<your-principal>")'
```

After an install by upload there is no such folder. Use the ID of the Backend canister from the engine console and `-n ic`. This form works in any folder, and it is the command that the dashboard shows:

```sh
icp canister call -n ic <backend-id> add_owner '(principal "<your-principal>")'
```

For this you need the `icp` CLI with your console identity. The console installs the bundle from your browser with the identity of your console sign-in. Link the CLI to the same sign-in one time, so that the CLI has the same principal: `icp identity link web <name> --app <engine-console-host>`, then `icp identity default <name>` ([Path 2](../README.md#path-2-the-icp-cli) explains both). After an upload, the one controller of both canisters is your console identity, and the linked CLI identity is the same principal. So this call works with it. If the call answers "not an owner", the CLI uses another identity: compare `icp identity principal` with the controller of the Backend canister in the engine console.

The command prints `(variant { ok })`. If a controller removes all owners with `set_owners`, the canister makes a new setup code and writes it to the log.

## Upgrade a source build

To upgrade a source build, run this from the repo folder:

```sh
git fetch --tags
git checkout "$(git tag --list 'v*' --sort=-v:refname | head -n 1)"
icp deploy -e ic
```

## Build from the source

The source build is another way, for people who want to build the app themselves. The two paths of the README install a bundle that is already built. You need git, Node.js 24 or later (with npm; the landing build runs `build.ts` directly), the icp CLI, mops and ic-wasm. Install the last three with `npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops`. These are the versions CI tests with. The install script checks that all of them are on your PATH.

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

## Engines with the operator app record

On newer engines the engine operator holds the app record, so after the deploy you register the app with `setApp`, as shown in [Newer engines](#newer-engines) below. This applies to an install with the CLI (the release bundle and the source build). An install by upload records the app in the console.

## Newer engines

On newer engines the engine operator registers the app. Call it with the canister IDs of your deploy:

```sh
icp canister call <engine-operator-id> setApp '(record { key = "cloud-engine-analytics"; name = "Analytics"; canisters = vec { record { canister_id = opt principal "<analytics-id>"; name = opt "Backend" }; record { canister_id = opt principal "<app-id>"; name = opt "Dashboard" } }; main_canister = principal "<app-id>"; base_url = "https://<app-id>.icp.net"; icon_path = "/icon.svg" })' -n ic
```

`setApp` replaces the whole record, so always pass every field and every canister. The field types here follow the console's app metadata; check them against the Candid of your engine operator, which is not in this repo.
