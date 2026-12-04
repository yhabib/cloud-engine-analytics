## What

One or two lines on the change.

## Why

The issue or the reason for the change.

## How it was checked

- [ ] bash scripts/ci.sh passes

Other manual checks:

## Workflows

- [ ] No file in .github/workflows/ changed. A needed workflow change is described here for a person to make.

## Owner approval

- [ ] This needs the owner's approval

The owner must approve these changes before merge:

- Anything in .github/ (workflows, CODEOWNERS, the PR template) and the ruleset of main.
- scripts/deploy.sh and the production deploy.
- canister/stable/before.most (it changes only after a release) and any canister change that is not stable-compatible with it. The analytics canister is only ever upgraded, never reinstalled.
- Releases: a git tag vX.Y.Z, the version field of tracker/package.json, scripts/release.sh, and the released sections of CHANGELOG.md.
- A new dependency, or a new major version of one, in any package.json or canister/mops.toml.
- LICENSE.

## Changelog

- [ ] CHANGELOG.md has a line under Unreleased if users see the change
