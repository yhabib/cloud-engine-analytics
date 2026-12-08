#!/usr/bin/env bash
# Tests of scripts/install.sh that need no network and no real icp.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

ok() { echo "ok: $1"; }
bad() { echo "FAIL: $1" >&2; failures=$((failures + 1)); }

subnet=tdb26-jop6k-aogll-7bbqx-3lrzr-52phe-ftjpm-kpvbw-ixgdc-lrmk6-kae
app_id=bkyz2-fmaaa-aaaaa-qaaaq-cai
analytics_id=bd3sg-teaaa-aaaaa-qaaba-cai
principal_id=aaaaa-aa

repo="$tmp/repo"
bin="$tmp/bin"
log="$tmp/icp.log"
mkdir -p "$repo/scripts" "$bin"
cp scripts/install.sh "$repo/scripts/install.sh"

# The PATH of every run holds only these stubs and the system commands the script needs.
stub() { printf '#!/bin/sh\nexit 0\n' > "$bin/$1"; chmod +x "$bin/$1"; }
for t in git npm mops ic-wasm; do stub "$t"; done
ln -s "$(command -v node)" "$bin/node"
for c in dirname mkdir; do ln -s "$(command -v "$c")" "$bin/$c"; done
cat > "$bin/icp" <<STUB
#!/bin/sh
echo "\$*" >> "$log"
case "\$1" in
  identity) echo $principal_id ;;
  deploy)
    [ "\$#" -eq 5 ] || { echo "icp: expected one deployment target" >&2; exit 2; }
    [ -z "\${ICP_FAIL:-}" ] || { echo "icp: deploy failed" >&2; exit 3; }
    mkdir -p .icp/data/mappings
    printf '{"analytics":"$analytics_id","app":"$app_id"}\n' > .icp/data/mappings/ic.ids.json ;;
  canister)
    [ -z "\${ICP_SETTINGS_FAIL:-}" ] || { echo "icp: settings update failed" >&2; exit 4; } ;;
esac
STUB
chmod +x "$bin/icp"

mapping="$repo/.icp/data/mappings/ic.ids.json"
reset() { rm -rf "$repo/.icp" "$log"; touch "$log"; }
deploys() { grep -c '^deploy' "$log" || true; }
settings_updates() { grep -c '^canister settings update' "$log" || true; }

# run <args...>: sets out, err and code from install.sh with only the stub PATH.
run() {
  code=0
  PATH="$bin" "$BASH" "$repo/scripts/install.sh" "$@" >"$tmp/out" 2>"$tmp/err" || code=$?
  out="$(cat "$tmp/out")"
  err="$(cat "$tmp/err")"
}

usage="usage: scripts/install.sh <subnet-id>
       scripts/install.sh --engine <name>"

expect_usage_error() {
  local label="$1"
  shift
  reset
  run "$@"
  if [ "$code" -eq 1 ] && [ "$err" = "$usage" ] && [ -z "$out" ] && [ ! -s "$log" ]; then
    ok "$label"
  else
    bad "$label: $code [$out] [$err] [$(cat "$log")]"
  fi
}

expect_usage_error "no argument"
expect_usage_error "engine without a name" --engine
expect_usage_error "empty engine name" --engine ""
expect_usage_error "too many engine arguments" --engine a b
expect_usage_error "multiple subnet arguments" "$subnet" extra
expect_usage_error "lone subnet flag" --subnet
expect_usage_error "engine flag with an equals sign" --engine=x
expect_usage_error "help with an extra argument" --help extra

run -h
if [ "$code" -eq 0 ] && [ "$out" = "$usage" ] && [ -z "$err" ]; then ok "-h"; else bad "-h: $code [$out]"; fi
run --help
if [ "$code" -eq 0 ] && [ "$out" = "$usage" ] && [ -z "$err" ]; then ok "--help"; else bad "--help: $code [$out] [$err]"; fi

reset
run not-a-subnet
if [ "$code" -eq 1 ] && [ "$err" = "error: not-a-subnet is not a subnet ID." ] && [ "$(deploys)" -eq 0 ]; then ok "bad subnet ID"; else bad "bad subnet ID: $code [$err]"; fi

# Missing tool: a PATH without mops.
mv "$bin/mops" "$tmp/mops"
check_missing_tool() {
  reset
  run "$@"
  if [ "$code" -eq 1 ] && [[ "$err" == *"error: mops is not installed."* ]] \
    && [[ "$err" == *"Install icp, ic-wasm and mops with: npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops"* ]] \
    && [ "$(grep -c 'is not installed' <<<"$err")" -eq 1 ] && [ "$(deploys)" -eq 0 ]; then
    ok "missing tool ($*)"
  else
    bad "missing tool ($*): $code [$err]"
  fi
}
check_missing_tool "$subnet"
check_missing_tool --engine my-engine
mv "$tmp/mops" "$bin/mops"

# Already installed.
check_already_installed() {
  reset
  mkdir -p "$repo/.icp/data/mappings"
  printf '{"analytics":"%s","app":"%s"}\n' "$analytics_id" "$app_id" > "$mapping"
  run "$@"
  if [ "$code" -eq 1 ] && [ "$err" = "error: the app is already installed. To upgrade, run: icp deploy -e ic" ] && [ "$(deploys)" -eq 0 ]; then
    ok "already installed ($*)"
  else
    bad "already installed ($*): $code [$err]"
  fi
}
check_already_installed "$subnet"
check_already_installed --engine my-engine

# Success.
expected="Installed Cloud Engine Analytics.
Dashboard: https://$app_id.icp.net
Backend: https://$analytics_id.icp.net
Next step: open the dashboard, sign in with Internet Identity, and run this once with the principal it shows:
  icp canister call -e ic analytics add_owner '(principal \"<your-principal>\")'"
check_success() {
  local expected_log="identity principal
deploy -e ic $1"
  shift
  reset
  run "$@"
  if [ "$code" -eq 0 ] && [ "$(tail -n 5 "$tmp/out")" = "$expected" ] && grep -q "$principal_id" "$tmp/out" \
    && [ "$(cat "$log")" = "$expected_log" ] && [ "$(deploys)" -eq 1 ] && [ "$(settings_updates)" -eq 0 ]; then
    ok "success ($*)"
  else
    bad "success ($*): $code [$out] [$(cat "$log")]"
  fi
}
check_success "--subnet $subnet" "$subnet"
check_success "--engine my-engine" --engine my-engine
check_success "--engine $subnet" --engine "$subnet"
check_success "--engine my  engine" --engine "my  engine"

# Failing deploy.
check_failing_deploy() {
  reset
  ICP_FAIL=1 run "$@"
  if [ "$code" -ne 0 ] && [[ "$err" == *"deploy failed"* ]] && ! grep -q Installed "$tmp/out" \
    && [ "$(settings_updates)" -eq 0 ]; then
    ok "failing deploy ($*)"
  else
    bad "failing deploy ($*): $code [$out] [$(cat "$log")]"
  fi
}
check_failing_deploy "$subnet"
check_failing_deploy --engine my-engine

# A failing settings update cannot fail the install: the script makes none.
reset
ICP_SETTINGS_FAIL=1 run "$subnet"
if [ "$code" -eq 0 ] && [[ "$out" == *"Installed Cloud Engine Analytics."* ]] \
  && [ "$(deploys)" -eq 1 ] && [ "$(settings_updates)" -eq 0 ]; then
  ok "failing settings update does not fail the install"
else
  bad "failing settings update: $code [$out] [$err]"
fi

if [ "$failures" -gt 0 ]; then echo "$failures test(s) failed" >&2; exit 1; fi
echo "all install tests passed"
