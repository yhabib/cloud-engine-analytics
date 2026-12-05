#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../tracker"

npm ci
npm run typecheck
npm test
npm run build
npm run size
npm run build:lib
