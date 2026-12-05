#!/usr/bin/env bash
# Production deploy of the three canisters by their existing ids: analytics,
# app, then landing. The canisters must exist and the deploy identity must be
# a controller of each: this only upgrades, it never creates or reinstalls.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

id='^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$'
for name in ANALYTICS_CANISTER_ID APP_CANISTER_ID LANDING_CANISTER_ID; do
  value="${!name:-}"
  if ! [[ "$value" =~ $id ]]; then
    echo "error: set $name to a canister id." >&2
    exit 1
  fi
done
export ANALYTICS_CANISTER_ID APP_CANISTER_ID LANDING_CANISTER_ID

mkdir -p .icp/data/mappings landing/.icp/data/mappings
printf '{\n  "analytics": "%s",\n  "app": "%s"\n}\n' "$ANALYTICS_CANISTER_ID" "$APP_CANISTER_ID" > .icp/data/mappings/ic.ids.json
printf '{\n  "landing": "%s"\n}\n' "$LANDING_CANISTER_ID" > landing/.icp/data/mappings/ic.ids.json

# The analytics canister holds live data: upgrade mode only.
icp deploy analytics -e ic --no-create --yes --mode upgrade
icp deploy app -e ic --no-create --yes
(cd landing && icp deploy landing -e ic --no-create --yes)

# The routes must exist as files on the app canister: fail when one is not 200.
bash scripts/check-app-routes.sh "https://${APP_CANISTER_ID}.icp.net"
