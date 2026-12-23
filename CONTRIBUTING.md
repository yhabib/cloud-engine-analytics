# Contributing

Thank you for helping. This guide shows how to set up, check and propose a change. Coding agents read [AGENTS.md](AGENTS.md), a short version of it.

## Setup

You need git, Node.js 24 (see `.nvmrc`), and these tools, installed with npm as CI installs them:

```sh
npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops
```

`mops` then installs the Motoko compiler (moc 1.14.0), pocket-ic 16.1.0 and wasmtime 33.0.0 from `canister/mops.toml`.

Clone the repo and select Node.js 24. `nvm use` reads `.nvmrc`:

```sh
git clone https://github.com/yhabib/cloud-engine-analytics
cd cloud-engine-analytics
nvm use
```

Each part installs its own packages. Run `npm ci` in `app/`, `landing/`, `tracker/` and `canister/pic/`, and `mops install` in `canister/`:

```sh
for part in app landing tracker canister/pic; do (cd "$part" && npm ci); done
(cd canister && mops install)
```

## Layout

- `canister/`: the Motoko analytics canister (the backend).
- `canister/pic/`: the PocketIC tests of the whole canister.
- `app/`: the static site with the dashboard, the settings and the tracker.
- `landing/`: the product site.
- `tracker/`: the tracking script.
- `scripts/`: the CI checks, the production deploy and the release script.

The Layout section of [README.md](README.md#layout) has the details.

## Validate

One command checks everything. You can run it from any folder:

```sh
bash scripts/ci.sh
```

It runs every `scripts/ci/*.sh`, each with `bash`, in C-locale sorted order. It is what the required `ci` check runs, so a pull request merges only when it passes.

You can also run a selection:

```sh
bash scripts/ci.sh --only <part>,<part>
bash scripts/ci.sh --except <part>,<part>
```

`--only` runs only the named checks, and `--except` runs each check but the named ones. A name is the file name without `.sh`. At the end the script prints the time of each check.

The `canister` check runs the benches only if a file that they read is not the same as on main (`scripts/unchanged.sh`). Run `git fetch` first, because it compares with your `origin/main`.

## Add a check

Add a file `scripts/ci/<part>.sh`. It must:

- start with `set -euo pipefail`,
- change to its folder with `cd "$(dirname "${BASH_SOURCE[0]}")/../.."`, plus the sub folder,
- exit non-zero on failure,
- pass alone in a fresh clone, because a CI job can run it without the other checks.

`scripts/ci.sh` picks it up by itself. The `rest` job of CI runs each check that has no job of its own, so a new check runs there. No workflow change is needed. A minimal example:

```sh
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../tracker"

npm ci
npm test
```

## Workflows

Files in `.github/workflows/` are changed by a person, never by an agent: the push of an agent that changes them is refused. An agent describes the needed change in its pull request instead.

## Owner approval

These changes need the approval of the owner (@yhabib) before merge:

1. Anything in `.github/` (workflows, CODEOWNERS, the PR template) and the ruleset of main.
2. `scripts/deploy.sh` and the production deploy.
3. `canister/stable/before.most` (it changes only after a release) and any canister change that is not stable-compatible with it. The analytics canister is only ever upgraded, never reinstalled.
4. Releases: a git tag `vX.Y.Z`, the version field of `tracker/package.json`, `scripts/release.sh`, and the released sections of `CHANGELOG.md`.
5. A new dependency, or a new major version of one, in any `package.json` or `canister/mops.toml`.
6. `LICENSE`.

`.github/CODEOWNERS` names @yhabib as code owner.

## Pull requests

- Make one change per pull request.
- Title it as a conventional commit, as in the git log: `feat(app): ...`, `fix(canister): ...`, `docs: ...`.
- Fill in the PR template.
- When users see the change, add a line under `## Unreleased` in `CHANGELOG.md`.
- Canister changes keep stable compatibility. See the Development section of [README.md](README.md#development). Never use reinstall.
