#!/usr/bin/env bash
set -euo pipefail

# Run from the repo root. No build here: it must stay fast.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bash -n scripts/release.sh
bash scripts/release-test.sh
# A version bump without a changelog section fails here.
bash scripts/release.sh --check "v$(node -p "require('./tracker/package.json').version")"
