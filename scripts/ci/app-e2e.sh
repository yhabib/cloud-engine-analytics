#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# The deploy job sets these values. E2E builds and tests must stay independent of production canisters.
unset ANALYTICS_CANISTER_ID APP_CANISTER_ID LANDING_CANISTER_ID AGENT_MANIFEST

npm ci
npm run build -w tracker
npm run build -w landing
cd app
npx playwright install chromium
npm run build:e2e
node --test e2e/serve.test.mjs e2e/csp.test.mjs
npx playwright test
