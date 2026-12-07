#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

npm ci
npm run build -w tracker
npm run build -w app
node --test app/size-check.test.mjs
node app/size-check.mjs app/dist
