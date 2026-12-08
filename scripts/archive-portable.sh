#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64 | Linux-x86_64) ;;
  *) echo 'release archives are supported on macOS arm64 and Linux x86-64' >&2; exit 1 ;;
esac

PACKAGE=$(PROFILE=release "$ROOT/scripts/package-portable.sh")
PACKAGE_ROOT=$(dirname "$PACKAGE")
NAME=$(basename "$PACKAGE")
ARCHIVE="$NAME.tar.gz"
STAGING=$(mktemp -d "$PACKAGE_ROOT/.archive.XXXXXXXX")
trap 'rm -rf "$STAGING"' EXIT
COPYFILE_DISABLE=1 tar -czf "$STAGING/$ARCHIVE" -C "$PACKAGE_ROOT" "$NAME"

# Check and test exactly what a recipient extracts, outside the checkout.
EXTRACTED=$(mktemp -d "${TMPDIR:-/tmp}/preview-release.XXXXXXXX")
trap 'rm -rf "$EXTRACTED" "$STAGING"' EXIT
(
  cd "$STAGING"
  shasum -a 256 "$ARCHIVE" > "$ARCHIVE.sha256"
  shasum -a 256 -c "$ARCHIVE.sha256" >&2
)
tar -xzf "$STAGING/$ARCHIVE" -C "$EXTRACTED"
node "$ROOT/tests/portable-release-smoke.mjs" "$EXTRACTED/$NAME" >&2
node "$ROOT/tests/portable-review-handoff.mjs" "$EXTRACTED/$NAME" >&2

mv "$STAGING/$ARCHIVE" "$STAGING/$ARCHIVE.sha256" "$PACKAGE_ROOT/"
printf '%s\n' "$PACKAGE_ROOT/$ARCHIVE"
