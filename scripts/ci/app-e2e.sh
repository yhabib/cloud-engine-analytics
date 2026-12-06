#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

npm ci
npm run build -w tracker
npm run build -w landing
cd app
npx playwright install chromium
npm run build:e2e
npx playwright test
