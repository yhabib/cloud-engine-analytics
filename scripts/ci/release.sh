#!/usr/bin/env bash
set -euo pipefail

# Run from the repo root. No build here: it must stay fast.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bash -n scripts/release.sh
bash scripts/release-test.sh
# A version bump without a changelog section fails here.
# Allow Unreleased entries in PRs while tracker/package.json stays at the last
# released version; the release workflow runs scripts/release.sh without this.
RELEASE_ALLOW_UNRELEASED=1 bash scripts/release.sh --check "v$(node -p "require('./tracker/package.json').version")"
