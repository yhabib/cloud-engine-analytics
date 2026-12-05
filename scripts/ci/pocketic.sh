#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister/pic"

npm ci
# Test files build to the same dist/head.wasm path. Run them one at a time
# so no test can read the module while another compiler is writing it.
npm test -- --test-concurrency=1
