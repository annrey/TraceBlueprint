#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64 | Linux-x86_64 | MINGW*-x86_64 | MINGW*-amd64 | MINGW*-AMD64 | MSYS*-x86_64 | MSYS*-amd64 | MSYS*-AMD64 | CYGWIN*-x86_64 | CYGWIN*-amd64 | CYGWIN*-AMD64 | Windows*-x86_64 | Windows*-amd64 | Windows*-AMD64) ;;
  *) echo 'release archives are supported on macOS arm64, Linux x86-64, and Windows x86-64' >&2; exit 1 ;;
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
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$ARCHIVE" > "$ARCHIVE.sha256"
    shasum -a 256 -c "$ARCHIVE.sha256" >&2
  else
    # Git Bash on Windows has no shasum. The line is the same two-space form.
    node --input-type=module -e '
      import { createHash } from "node:crypto";
      import { readFileSync, writeFileSync } from "node:fs";
      import { basename } from "node:path";
      const file = process.argv[1];
      const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
      const line = `${hash}  ${basename(file)}\n`;
      writeFileSync(`${file}.sha256`, line);
      const recorded = readFileSync(`${file}.sha256`, "utf8").trim().split(/\s+/)[0];
      if (recorded !== hash) {
        console.error("checksum mismatch");
        process.exit(1);
      }
    ' "$ARCHIVE"
  fi
)
tar -xzf "$STAGING/$ARCHIVE" -C "$EXTRACTED"
node "$ROOT/tests/portable-release-smoke.mjs" "$EXTRACTED/$NAME" >&2
node "$ROOT/tests/portable-review-handoff.mjs" "$EXTRACTED/$NAME" >&2

mv "$STAGING/$ARCHIVE" "$STAGING/$ARCHIVE.sha256" "$PACKAGE_ROOT/"
printf '%s\n' "$PACKAGE_ROOT/$ARCHIVE"
