#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister/pic"

# The tests import shared/api.ts, which needs the packages of the repo root.
(cd ../.. && npm ci)
npm ci

# Compile the canister once, new on each run. Every test file then reads this wasm.
unset CEA_HEAD_WASM
CEA_HEAD_WASM="$(node --input-type=module -e 'import { headWasm } from "./setup.mjs"; console.log(await headWasm());')"
export CEA_HEAD_WASM

# Each test file starts its own PocketIC server, so files can run at the same time.
npm test -- --test-concurrency=4
