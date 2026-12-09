#!/bin/sh
set -eu

PROFILE="${PROFILE:-release}"
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PACKAGE_VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' "$ROOT/Cargo.toml" | head -n 1)
VERSION="${VERSION:-$PACKAGE_VERSION}"
RELEASE_NOTES="$ROOT/docs/release-notes/$PACKAGE_VERSION.md"
# Git Bash reports MINGW64_NT-* or MSYS_NT-*. The archive name stays
# windows-x86_64, matching linux-x86_64 and darwin-arm64.
case "$(uname -s)" in
  Darwin) OS=darwin ;;
  Linux) OS=linux ;;
  MINGW*|MSYS*|CYGWIN*|Windows*) OS=windows ;;
  *) echo "unsupported package platform: $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64|AMD64) ARCH=x86_64 ;;
  arm64|aarch64) ARCH=arm64 ;;
  *) echo "unsupported package architecture: $(uname -m)" >&2; exit 1 ;;
esac

case "$VERSION" in
  ''|*[!a-zA-Z0-9.+-]*) echo "invalid package version: $VERSION" >&2; exit 1 ;;
esac

BINARY="$ROOT/target/$PROFILE/preview-provenance"
if [ -f "$BINARY.exe" ]; then
  BINARY="$BINARY.exe"
fi

for required in "$BINARY" "$ROOT/web/dist/index.html" "$ROOT/examples/demo.bundle.json" "$ROOT/examples/demo.finding.json" "$ROOT/LICENSE" "$RELEASE_NOTES"; do
  if [ ! -e "$required" ]; then
    echo "missing build artifact or package input: $required" >&2
    exit 1
  fi
done

PACKAGE_ROOT="$ROOT/target/portable"
DEST="$PACKAGE_ROOT/preview-provenance-$VERSION-$OS-$ARCH"
mkdir -p "$PACKAGE_ROOT"

case "$DEST" in
  "$PACKAGE_ROOT"/preview-provenance-*) ;;
  *)
    echo "refusing unexpected package destination: $DEST" >&2
    exit 1
    ;;
esac

STAGING=$(mktemp -d "$PACKAGE_ROOT/.package.XXXXXXXX")
trap 'rm -rf "$STAGING"' EXIT
mkdir -p "$STAGING/web" "$STAGING/examples"
cp "$BINARY" "$STAGING/$(basename "$BINARY")"
cp -R "$ROOT/web/dist" "$STAGING/web/dist"
cp "$ROOT/examples/demo.bundle.json" "$ROOT/examples/demo.finding.json" "$STAGING/examples/"
cp "$ROOT/LICENSE" "$STAGING/LICENSE"
cp "$RELEASE_NOTES" "$STAGING/RELEASE-NOTES.md"
node "$ROOT/scripts/portable-notices.mjs" > "$STAGING/THIRD-PARTY-NOTICES.txt"
{
  printf 'version=%s\nplatform=%s-%s\nprofile=%s\n' "$VERSION" "$OS" "$ARCH" "$PROFILE"
  if git -C "$ROOT" rev-parse --show-toplevel >/dev/null 2>&1; then
    printf 'sourceRevision=%s\n' "$(git -C "$ROOT" rev-parse HEAD)"
    if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
      printf '%s\n' 'workingTree=modified'
    else
      printf '%s\n' 'workingTree=clean'
    fi
  fi
} > "$STAGING/BUILD-INFO.txt"

if [ -e "$DEST" ]; then
  BACKUP="$DEST.pre-existing-$(date +%s)"
  if [ -e "$BACKUP" ]; then
    echo "refusing to replace existing backup: $BACKUP" >&2
    exit 1
  fi
  mv "$DEST" "$BACKUP"
  echo "preserved existing package directory as $BACKUP" >&2
fi

mv "$STAGING" "$DEST"
printf '%s\n' "$DEST" > "$PACKAGE_ROOT/latest-path"
printf '%s\n' "$DEST"
