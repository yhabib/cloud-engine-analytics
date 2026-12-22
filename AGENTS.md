# Agents

Short guide for coding agents. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest.

## Setup

```sh
nvm use # Node.js 24, from .nvmrc
npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops
for part in app landing tracker canister/pic; do (cd "$part" && npm ci); done
(cd canister && mops install)
```

## Validate

Run this before each push, from any folder:

```sh
bash scripts/ci.sh
```

It runs every `scripts/ci/*.sh`. `--only a,b` runs only the checks `a` and `b`, and `--except a,b` runs each check but these two (a name is the file name without `.sh`). At the end it prints the time of each check. The required `ci` check runs the same command, and your pull request merges on its own when `ci` passes.

## Add a check

Add `scripts/ci/<part>.sh`. It starts with `set -euo pipefail`, changes to its folder with `cd "$(dirname "${BASH_SOURCE[0]}")/../.."` (plus the sub folder), and exits non-zero on failure. `scripts/ci.sh` picks it up by itself. It must pass alone in a fresh clone. The `rest` job of CI runs each check that has no job of its own, so a new check runs there by itself. No workflow change is needed.

## Workflows

You cannot change files in `.github/workflows/`: your push is refused. Describe the needed change in the pull request instead. A person makes it.

## Owner approval

These changes need the approval of the owner (@yhabib) before merge:

1. Anything in `.github/` (workflows, CODEOWNERS, the PR template) and the ruleset of main.
2. `scripts/deploy.sh` and the production deploy.
3. `canister/stable/before.most` (it changes only after a release) and any canister change that is not stable-compatible with it. The analytics canister is only ever upgraded, never reinstalled.
4. Releases: a git tag `vX.Y.Z`, the version field of `tracker/package.json`, `scripts/release.sh`, and the released sections of `CHANGELOG.md`.
5. A new dependency, or a new major version of one, in any `package.json` or `canister/mops.toml`.
6. `LICENSE`.
