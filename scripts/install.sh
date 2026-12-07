#!/usr/bin/env bash
# One-command install of the app on an engine: checks the tools, creates and
# installs both canisters (analytics and app) on the given subnet, sets the
# 90-day freezing threshold on analytics, then prints the dashboard URL and the
# next step. Run the identity steps first (icp identity link web, icp identity
# default): only an engine admin can create canisters.
# For an upgrade of an installed app use: icp deploy -e ic
set -euo pipefail

usage='usage: scripts/install.sh <subnet-id>'

if [ "$#" -eq 1 ] && { [ "$1" = "-h" ] || [ "$1" = "--help" ]; }; then
  echo "$usage"
  exit 0
fi
if [ "$#" -ne 1 ]; then
  echo "$usage" >&2
  exit 1
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.."

subnet="$1"
id='^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$'
if ! [[ "$subnet" =~ $id ]]; then
  echo "error: $subnet is not a subnet ID." >&2
  exit 1
fi

missing=0
for tool in git node npm icp mops ic-wasm; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "error: $tool is not installed." >&2
    missing=1
  fi
done
if [ "$missing" -ne 0 ]; then
  echo "Install icp, ic-wasm and mops with: npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops" >&2
  exit 1
fi

mapping=.icp/data/mappings/ic.ids.json
# Prints "<your-dashboard-id> <your-backend-id>" when the file holds both IDs.
read_ids='
const re = /^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$/;
try {
  const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  if (re.test(m.app) && re.test(m.analytics)) console.log(m.app + " " + m.analytics);
} catch (e) {}
'
if [ -f "$mapping" ] && [ -n "$(node -e "$read_ids" "$mapping")" ]; then
  echo "error: the app is already installed. To upgrade, run: icp deploy -e ic" >&2
  exit 1
fi

echo "Deploying principal: $(icp identity principal)"
icp deploy -e ic --subnet "$subnet"

ids="$(node -e "$read_ids" "$mapping" 2>/dev/null || true)"
if [ -z "$ids" ]; then
  echo "error: $mapping does not hold both canister IDs after the deploy." >&2
  exit 1
fi
app_id="${ids%% *}"
analytics_id="${ids##* }"

if ! icp canister settings update analytics -e ic --freezing-threshold 90d; then
  echo "Dashboard: https://$app_id.icp.net"
  echo "Backend: https://$analytics_id.icp.net"
  echo "error: failed to set the 90-day freezing threshold on analytics. Run by hand: icp canister settings update analytics -e ic --freezing-threshold 90d" >&2
  exit 1
fi

echo "Freezing threshold of analytics: 90 days."
echo "Installed Cloud Engine Analytics."
echo "Dashboard: https://$app_id.icp.net"
echo "Backend: https://$analytics_id.icp.net"
echo "Next step: open the dashboard, sign in with Internet Identity, and run this once with the principal it shows:"
echo "  icp canister call -e ic analytics add_owner '(principal \"<your-principal>\")'"
