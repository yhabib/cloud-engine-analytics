#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

npm ci
npm run build -w tracker
npm run build:probe -w tracker
cd app

if [ "$(uname -s)" != "Linux" ] || [ "$(id -u)" -eq 0 ] || sudo -n true 2>/dev/null; then
  npx playwright install --with-deps chromium firefox webkit
  npx playwright test -c playwright.tracker.config.ts
else
  npx playwright install chromium firefox webkit
  if ldconfig -p 2>/dev/null | grep -q 'libgtk-4\.so\.1' && ldconfig -p 2>/dev/null | grep -q 'libevent-2\.1\.so\.7'; then
    npx playwright test -c playwright.tracker.config.ts
  else
    echo "Skipping webkit: missing system libraries and passwordless sudo is unavailable." >&2
    npx playwright test -c playwright.tracker.config.ts --project=chromium --project=firefox
  fi
fi
