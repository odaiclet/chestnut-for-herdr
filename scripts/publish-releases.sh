#!/usr/bin/env bash
# Run by .github/workflows/release.yml. Makes the GitHub Release (and tag) of the version in VERSION when it has
# none yet, with its notes from CHANGELOG.md. Older versions that have a tag but no Release get one too.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/release-notes.cjs --check
current="$(tr -d '[:space:]' < VERSION)"
for v in $(node scripts/release-notes.cjs --list); do
  if gh release view "v$v" >/dev/null 2>&1; then continue; fi
  latest=false
  if [ "$v" = "$current" ]; then latest=true
  elif ! git rev-parse -q --verify "refs/tags/v$v" >/dev/null; then continue
  fi
  node scripts/release-notes.cjs "$v" > release-notes.tmp
  gh release create "v$v" --title "Chestnut $v" --notes-file release-notes.tmp --target "$(git rev-parse HEAD)" --latest="$latest"
  rm -f release-notes.tmp
  echo "released $v"
done
