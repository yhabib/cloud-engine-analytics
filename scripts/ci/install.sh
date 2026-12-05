#!/usr/bin/env bash
set -euo pipefail

# Run from the repo root. No build here: it must stay fast.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bash -n scripts/install.sh
bash scripts/install-test.sh
