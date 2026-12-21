#!/usr/bin/env bash
# Tests of scripts/release.sh that need no build.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# shellcheck source=scripts/release.sh
source scripts/release.sh

root="$PWD"
fixture="$root/scripts/release-fixtures/CHANGELOG.md"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

ok() { echo "ok: $1"; }
bad() { echo "FAIL: $1" >&2; failures=$((failures + 1)); }

expect_section() {
  local version="$1" expected="$2" got
  got="$(changelog_section "$fixture" "$version")"
  if [ "$got" = "$expected" ]; then ok "section $version"; else bad "section $version: got [$got]"; fi
}

expect_section 0.2.0 "Second release.

### Added

- Thing one.
- Thing two with \`code\`.

### Fixed

- Bug one."
expect_section 0.1.0 "- Only the first."
expect_section 0.10.0 "- Tenth minor."
expect_section 0.1 ""
expect_section 0x1x0 ""

# expect_error <name> <tag> <changelog> <package.json>: the script must fail with "error: ".
expect_error() {
  local name="$1" tag="$2" changelog="$3" package="$4" out
  if out="$(RELEASE_CHANGELOG="$changelog" RELEASE_PACKAGE_JSON="$package" bash scripts/release.sh --check "$tag" 2>&1 >/dev/null)"; then
    bad "$name: expected a failure"
  elif [[ "$out" == "error: "* ]] && [ "$(printf '%s\n' "$out" | wc -l)" -eq 1 ]; then
    ok "$name"
  else
    bad "$name: bad message [$out]"
  fi
}

pkg() { printf '{ "name": "x", "version": "%s" }\n' "$1" > "$tmp/package-$1.json"; echo "$tmp/package-$1.json"; }

printf '# Changelog\n\n## 0.3.0\n\nNo bullets here.\n\n## 0.2.0\n\n- x\n' > "$tmp/nobullet.md"
printf '# Changelog\n\n## Unreleased\n\n- Pending change.\n\n## 0.1.0\n\n- First release.\n' > "$tmp/unreleased-bullet.md"
printf '# Changelog\n\n## Unreleased\n\n### Added\n\n## 0.1.0\n\n- First release.\n' > "$tmp/unreleased-heading.md"
printf '# Changelog\n\n## Unreleased\n\n   \n\t\n\n## 0.1.0\n\n- First release.\n' > "$tmp/unreleased-blank.md"
printf '# Changelog\n\n## 0.1.0\n\n- First release.\n' > "$tmp/no-unreleased.md"

expect_error "missing version" v0.3.0 "$fixture" "$(pkg 0.3.0)"
expect_error "section without a bullet" v0.3.0 "$tmp/nobullet.md" "$(pkg 0.3.0)"
expect_error "tag without v" 0.1.0 "$fixture" "$(pkg 0.1.0)"
expect_error "short tag" v0.1 "$fixture" "$(pkg 0.1.0)"
expect_error "pre-release tag" v0.1.0-rc.1 "$fixture" "$(pkg 0.1.0)"
expect_error "tag differs from package.json" v0.1.0 "$fixture" "$(pkg 0.2.0)"
expect_error "missing changelog file" v0.2.0 "$tmp/none.md" "$(pkg 0.2.0)"
expect_error "unreleased has a bullet" v0.1.0 "$tmp/unreleased-bullet.md" "$(pkg 0.1.0)"
expect_error "unreleased has a subsection heading" v0.1.0 "$tmp/unreleased-heading.md" "$(pkg 0.1.0)"

# Passing cases.
for v in 0.1.0 0.2.0 0.10.0; do
  if RELEASE_CHANGELOG="$fixture" RELEASE_PACKAGE_JSON="$(pkg "$v")" bash scripts/release.sh --check "v$v" >/dev/null; then
    ok "check passes for v$v"
  else
    bad "check fails for v$v"
  fi
done

if RELEASE_ALLOW_UNRELEASED=1 RELEASE_CHANGELOG="$tmp/unreleased-bullet.md" RELEASE_PACKAGE_JSON="$(pkg 0.1.0)" bash scripts/release.sh --check v0.1.0 >/dev/null; then
  ok "unreleased bullet passes with RELEASE_ALLOW_UNRELEASED=1"
else
  bad "unreleased bullet failed with RELEASE_ALLOW_UNRELEASED=1"
fi

if RELEASE_CHANGELOG="$tmp/unreleased-blank.md" RELEASE_PACKAGE_JSON="$(pkg 0.1.0)" bash scripts/release.sh --check v0.1.0 >/dev/null; then
  ok "unreleased with only blank lines passes"
else
  bad "unreleased with only blank lines failed"
fi

if RELEASE_CHANGELOG="$tmp/no-unreleased.md" RELEASE_PACKAGE_JSON="$(pkg 0.1.0)" bash scripts/release.sh --check v0.1.0 >/dev/null; then
  ok "changelog without Unreleased heading passes"
else
  bad "changelog without Unreleased heading failed"
fi

# A bad tag must fail before any build or output directory.
if bash scripts/release.sh 0.1.0 "$tmp/out" 2>/dev/null || [ -e "$tmp/out" ]; then bad "bad tag built something"; else ok "no output on a bad tag"; fi

mkdir "$tmp/bin"
cat > "$tmp/bin/icp" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$ICP_CALLS"
case "$ICP_REPLY" in
  match) echo '("0.1.0")' ;;
  mismatch) echo '("0.2.0")' ;;
  stale)
    if [ "$(wc -l < "$ICP_CALLS")" -eq 1 ]; then echo '("0.2.0")'; else echo '("0.1.0")'; fi
    ;;
  empty) ;;
  fail) echo 'query failed' >&2; exit 1 ;;
esac
EOF
chmod +x "$tmp/bin/icp"

expect_live() {
  local name="$1" tag="$2" reply="$3" expected_status="$4" expected_output="$5"
  local call_log="$tmp/icp-calls" status=0 output expected_calls
  shift 5
  expected_calls="$(printf '%s\n' "$@")"
  : > "$call_log"
  output="$(PATH="$tmp/bin:$PATH" ICP_CALLS="$call_log" ICP_REPLY="$reply" \
    RELEASE_LIVE_TRIES=3 RELEASE_LIVE_WAIT=0 bash scripts/release.sh --live "$tag" 2>&1)" || status=$?
  if [ "$status" -ne "$expected_status" ] || [ "$output" != "$expected_output" ]; then
    bad "$name: got status $status and output [$output]"
  elif [ "$(cat "$call_log")" != "$expected_calls" ]; then
    bad "$name: got calls [$(cat "$call_log")]"
  else
    ok "$name"
  fi
}

analytics_call="canister call analytics version () --query -e ic"
match_message="live version 0.1.0 matches v0.1.0"
read_error="error: the live version could not be read."
unset ANALYTICS_CANISTER_ID
expect_live "live version matches" v0.1.0 match 0 "$match_message" "$analytics_call"
expect_live "live version mismatch retries three times" v0.1.0 mismatch 1 \
  "error: the live version 0.2.0 does not match the tag v0.1.0." "$analytics_call" "$analytics_call" "$analytics_call"
expect_live "stale live version catches up" v0.1.0 stale 0 "$match_message" "$analytics_call" "$analytics_call"
expect_live "failing live query" v0.1.0 fail 1 "$read_error" "$analytics_call" "$analytics_call" "$analytics_call"
expect_live "empty live response" v0.1.0 empty 1 "$read_error" "$analytics_call" "$analytics_call" "$analytics_call"
expect_live "bad live tag" 0.1.0 match 1 "error: the tag '0.1.0' must look like v1.2.3."
ANALYTICS_CANISTER_ID=rrkah-fqaaa-aaaaa-aaaaq-cai expect_live "live query by id" v0.1.0 match 0 "$match_message" \
  "canister call rrkah-fqaaa-aaaaa-aaaaq-cai version () --query -n ic"
ANALYTICS_CANISTER_ID=bad-id expect_live "bad analytics id" v0.1.0 match 1 "error: set ANALYTICS_CANISTER_ID to a canister id."
ANALYTICS_CANISTER_ID='' expect_live "empty analytics id" v0.1.0 match 1 "error: set ANALYTICS_CANISTER_ID to a canister id."

# check_bundle: archives packed from small placeholder files.
bundle_dir="$tmp/bundle"
pack_bundle() { # <name> <icp.yaml> [paths to leave out]
  local name="$1" yaml="$2" skip p
  shift 2
  rm -rf "$bundle_dir"
  mkdir -p "$bundle_dir/canisters" "$bundle_dir/plugins/app/0/dirs/dist"
  cp "$yaml" "$bundle_dir/icp.yaml"
  cp "$root/icp_appmanifest.yaml" "$bundle_dir/icp_appmanifest.yaml"
  for p in canisters/analytics.wasm canisters/app.wasm plugins/app/0/dirs/dist/index.html \
    plugins/app/0/dirs/dist/tracker.js plugins/app/0/dirs/dist/tracker.auto.js; do
    echo placeholder > "$bundle_dir/$p"
  done
  for skip in "$@"; do rm "$bundle_dir/$skip"; done
  # shellcheck disable=SC2046
  (cd "$bundle_dir" && tar -czf "$tmp/$name.icp" $(ls))
}

good_yaml="$root/scripts/release-fixtures/bundle/icp.yaml"
pack_bundle good-bundle "$good_yaml"
if (check_bundle "$tmp/good-bundle.icp") >/dev/null 2>&1; then ok "good bundle passes"; else bad "good bundle failed"; fi

# expect_bundle_error <name> <archive>
expect_bundle_error() {
  local name="$1" out
  if out="$(check_bundle "$2" 2>&1 >/dev/null)"; then
    bad "$name: expected a failure"
  elif [[ "$out" == "error: "* ]] && [ "$(printf '%s\n' "$out" | wc -l)" -eq 1 ]; then
    ok "$name"
  else
    bad "$name: bad message [$out]"
  fi
}
# check_bundle calls exit through fail, so each case runs in a subshell.
expect_bundle() { ( expect_bundle_error "$@" ) ; }

pack_bundle no-yaml "$good_yaml" icp.yaml
expect_bundle "bundle without icp.yaml" "$tmp/no-yaml.icp"
sed 's/__META_NAME: Backend/__META_NAME: rrkah-fqaaa-aaaaa-aaaaq-cai/' "$good_yaml" > "$tmp/id.yaml"
pack_bundle with-id "$tmp/id.yaml"
expect_bundle "bundle with a canister id" "$tmp/with-id.icp"
sed 's/__META_NAME: Backend/ANALYTICS_CANISTER_ID: x/' "$good_yaml" > "$tmp/var.yaml"
pack_bundle with-var "$tmp/var.yaml"
expect_bundle "bundle with ANALYTICS_CANISTER_ID" "$tmp/with-var.icp"
pack_bundle no-manifest "$good_yaml" icp_appmanifest.yaml
expect_bundle "bundle without icp_appmanifest.yaml" "$tmp/no-manifest.icp"
pack_bundle no-app "$good_yaml" canisters/app.wasm
expect_bundle "bundle without app.wasm" "$tmp/no-app.icp"
pack_bundle no-auto "$good_yaml" plugins/app/0/dirs/dist/tracker.auto.js
expect_bundle "bundle without tracker.auto.js" "$tmp/no-auto.icp"
echo junk > "$tmp/junk.icp"
expect_bundle "unreadable bundle" "$tmp/junk.icp"

if [ "$failures" -gt 0 ]; then echo "$failures test(s) failed" >&2; exit 1; fi
echo "all release tests passed"
