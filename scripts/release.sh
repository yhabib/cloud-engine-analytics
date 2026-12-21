#!/usr/bin/env bash
# Builds the release files of a tag: the analytics and app WASMs, the bundle
# cloud-engine-analytics.icp (icp project bundle: icp.yaml, icp_appmanifest.yaml,
# the WASMs and the built dashboard), SHA256SUMS and notes.md (the CHANGELOG.md section of the
# version).
#
# Usage: bash scripts/release.sh <tag> <out-dir>
#        bash scripts/release.sh --check <tag>    (checks only: no build, no files)
#        bash scripts/release.sh --live <tag>     (checks the deployed analytics version)
#
# Fails if the "## Unreleased" section of CHANGELOG.md has any non-blank line;
# set RELEASE_ALLOW_UNRELEASED=1 to skip this check (used by scripts/ci/release.sh).
# RELEASE_CHANGELOG and RELEASE_PACKAGE_JSON override the files that are read
# (used by scripts/release-test.sh). When sourced, it only defines functions.
set -euo pipefail

fail() {
  echo "error: $*" >&2
  exit 1
}

# changelog_section <file> <version>: prints the body of the "## <version>"
# section. The heading is compared as a whole line (no regex), the body runs up
# to the next line starting with "## ", and leading and trailing blank lines are
# dropped. Prints nothing when the heading is missing.
changelog_section() {
  awk -v heading="## $2" '
    found && index($0, "## ") == 1 { exit }
    found { lines[++n] = $0; next }
    $0 == heading { found = 1 }
    END {
      first = 1
      while (first <= n && lines[first] ~ /^[[:space:]]*$/) first++
      while (n >= first && lines[n] ~ /^[[:space:]]*$/) n--
      for (i = first; i <= n; i++) print lines[i]
    }
  ' "$1"
}

# changelog_has_heading <file> <version>: succeeds when the heading line exists.
changelog_has_heading() {
  grep -Fxq -- "## $2" "$1"
}

check_tag() {
  local tag="$1"
  [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "the tag '$tag' must look like v1.2.3."
}

# check_release <tag>: runs every check, sets RELEASE_VERSION and RELEASE_NOTES.
check_release() {
  local tag="$1" changelog="${RELEASE_CHANGELOG:-CHANGELOG.md}" package="${RELEASE_PACKAGE_JSON:-tracker/package.json}"
  check_tag "$tag"
  [ -f "$package" ] || fail "$package not found."
  local version
  version="$(node -p "require(require('path').resolve(process.argv[1])).version" "$package" 2>/dev/null)" ||
    fail "cannot read the version of $package."
  [ "$tag" = "v$version" ] || fail "the tag $tag does not match the version $version of $package."
  [ -f "$changelog" ] || fail "$changelog not found."
  changelog_has_heading "$changelog" "${tag#v}" || fail "$changelog has no '## ${tag#v}' section."
  RELEASE_VERSION="${tag#v}"
  RELEASE_NOTES="$(changelog_section "$changelog" "$RELEASE_VERSION")"
  printf '%s\n' "$RELEASE_NOTES" | grep -q '^- ' || fail "the '## $RELEASE_VERSION' section of $changelog has no '- ' line."
  if [ "${RELEASE_ALLOW_UNRELEASED:-}" != "1" ]; then
    local unreleased
    unreleased="$(changelog_section "$changelog" Unreleased)"
    [ -z "$unreleased" ] ||
      fail "the '## Unreleased' section of $changelog has entries; move them into '## $RELEASE_VERSION' before tagging $tag."
  fi
}

check_live() {
  local tag="$1"
  check_tag "$tag"

  local target=analytics network_flag=-e
  if [[ -v ANALYTICS_CANISTER_ID ]]; then
    local id='^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$' # Same pattern as deploy.sh.
    [[ "$ANALYTICS_CANISTER_ID" =~ $id ]] || fail "set ANALYTICS_CANISTER_ID to a canister id."
    target="$ANALYTICS_CANISTER_ID"
    network_flag=-n
  fi

  local tries="${RELEASE_LIVE_TRIES:-5}" wait="${RELEASE_LIVE_WAIT:-10}"
  local candid='^[[:space:]]*\([[:space:]]*"([^"[:cntrl:]]+)"[[:space:]]*\)[[:space:]]*$'
  local attempt output version=""
  for ((attempt = 1; attempt <= tries; attempt++)); do
    if output="$(icp canister call "$target" version '()' --query "$network_flag" ic 2>/dev/null)" &&
      [[ "$output" =~ $candid ]]; then
      version="${BASH_REMATCH[1]}"
      if [ "$version" = "${tag#v}" ]; then
        echo "live version $version matches $tag"
        return 0
      fi
    fi
    if ((attempt < tries)); then
      sleep "$wait"
    fi
  done

  [ -n "$version" ] || fail "the live version could not be read."
  fail "the live version $version does not match the tag $tag."
}

# stage_wasm <canister> <out-dir>: copies the built artifact of icp build under
# its agreed name, chosen from the file's magic bytes. Fails when it is missing
# or is neither a WASM nor a gzip file.
stage_wasm() {
  local name="$1" out="$2" magic ext src
  src=".icp/cache/artifacts/$name"
  [ -s "$src" ] || fail "the build of $name left no file at .icp/cache/artifacts/$name (did the icp-cli layout change?)."
  magic="$(head -c 4 "$src" | od -An -tx1 | tr -d ' \n')"
  case "$magic" in
    0061736d) ext="wasm" ;;
    1f8b*) ext="wasm.gz" ;;
    *) fail "$src is neither a WASM nor a gzip file." ;;
  esac
  cp "$src" "$out/$name.$ext"
  echo "$name.$ext"
}

# check_bundle <archive>: fails unless the archive is a usable bundle: it has
# icp.yaml, the app manifest and both WASMs, the dashboard files, and an icp.yaml with no canister
# id (neither a variable nor a literal id of a deployed canister).
check_bundle() {
  local archive="$1" listing yaml entry match
  listing="$(tar -tzf "$archive" 2>/dev/null)" || fail "cannot read the bundle $archive."
  listing="$(printf '%s\n' "$listing" | sed 's|^\./||')"
  for entry in icp.yaml icp_appmanifest.yaml canisters/analytics.wasm canisters/app.wasm; do
    printf '%s\n' "$listing" | grep -Fxq -- "$entry" || fail "the bundle $archive has no $entry."
  done
  local line found
  for entry in /dist/index.html /dist/tracker.js /dist/tracker.auto.js; do
    found=0
    while IFS= read -r line; do
      [[ "$line" == *"$entry" ]] && found=1
    done <<< "$listing"
    [ "$found" -eq 1 ] || fail "the bundle $archive has no entry ending in $entry."
  done
  yaml="$(tar -xzOf "$archive" icp.yaml 2>/dev/null)" || fail "cannot read icp.yaml of the bundle $archive."
  for entry in ANALYTICS_CANISTER_ID APP_CANISTER_ID LANDING_CANISTER_ID; do
    ! printf '%s\n' "$yaml" | grep -Fq -- "$entry" || fail "the icp.yaml of the bundle $archive mentions $entry."
  done
  match="$(printf '%s\n' "$yaml" | grep -oE -m1 '[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}' | head -n 1 || true)"
  [ -z "$match" ] || fail "the icp.yaml of the bundle $archive has a canister id: $match."
}

main() {
  local caller="$PWD"
  cd "$(dirname "${BASH_SOURCE[0]}")/.."

  if [ "${1:-}" = "--check" ]; then
    [ "$#" -eq 2 ] || fail "usage: bash scripts/release.sh --check <tag>"
    check_release "$2"
    echo "release checks passed for $2"
    exit 0
  fi
  if [ "${1:-}" = "--live" ]; then
    [ "$#" -eq 2 ] || fail "usage: bash scripts/release.sh --live <tag>"
    check_live "$2"
    exit 0
  fi
  [ "$#" -eq 2 ] || fail "usage: bash scripts/release.sh <tag> <out-dir>"
  local tag="$1" out="$2"
  [ -n "$out" ] || fail "the out-dir is empty."
  check_release "$tag"

  # Resolve before the build; the out-dir may be relative to the caller.
  case "$out" in /*) ;; *) out="$caller/$out" ;; esac

  # The deploy job sets these ids. A bundle built with them would hard-wire the
  # production backend into the dashboard; without them the dashboard reads it
  # from the PUBLIC_CANISTER_ID:analytics variable of the asset canister.
  unset ANALYTICS_CANISTER_ID APP_CANISTER_ID LANDING_CANISTER_ID

  rm -f .icp/cache/artifacts/analytics .icp/cache/artifacts/app
  icp build analytics app >&2

  mkdir -p "$out"
  local files=() f
  for f in analytics app; do
    files+=("$(stage_wasm "$f" "$out")")
  done
  icp project bundle --output "$out/cloud-engine-analytics.icp" >&2
  check_bundle "$out/cloud-engine-analytics.icp"
  files+=(cloud-engine-analytics.icp)
  (cd "$out" && sha256sum "${files[@]}" > SHA256SUMS)
  printf '%s\n' "$RELEASE_NOTES" > "$out/notes.md"
  (cd "$out" && sha256sum -c SHA256SUMS >&2)
  echo "release $tag written to $out"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
