#!/usr/bin/env bash
# Point the wrapper at a UXCam iOS SDK release from https://github.com/uxcam/uxcam-ios.
#
#   scripts/update-ios-sdk.sh 3.13.0
#
# Copies the checksum from that release's Package.swift into RNUxcam.podspec, and sets the
# version in RNUxcam.podspec and Package.swift. Before trusting it, it downloads the release
# XCFramework and checks the checksum against the file.
set -euo pipefail

VERSION="${1:?usage: $0 <uxcam-ios version, e.g. 3.13.0>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="https://github.com/uxcam/uxcam-ios"

CHECKSUM="$(curl -fsSL "https://raw.githubusercontent.com/uxcam/uxcam-ios/$VERSION/Package.swift" \
  | sed -n 's/^let checksum = "\([0-9a-f]\{64\}\)".*/\1/p')"
[ -n "$CHECKSUM" ] || { echo "No checksum found in uxcam-ios $VERSION Package.swift" >&2; exit 1; }

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
curl -fsSL --retry 3 "$REPO/releases/download/$VERSION/UXCam.xcframework.zip" -o "$TMP/sdk.zip"
ACTUAL="$(shasum -a 256 "$TMP/sdk.zip" | cut -d ' ' -f 1)"
[ "$ACTUAL" = "$CHECKSUM" ] || { echo "Release asset checksum $ACTUAL != Package.swift $CHECKSUM" >&2; exit 1; }

sed -i.bak \
  -e "s/^uxcam_version  = '.*'/uxcam_version  = '$VERSION'/" \
  -e "s/^uxcam_checksum = '.*'/uxcam_checksum = '$CHECKSUM'/" \
  "$ROOT/RNUxcam.podspec"
sed -i.bak "s/^let uxcamVersion: Version = \".*\"/let uxcamVersion: Version = \"$VERSION\"/" "$ROOT/Package.swift"
rm -f "$ROOT/RNUxcam.podspec.bak" "$ROOT/Package.swift.bak"

echo "UXCam iOS SDK -> $VERSION ($CHECKSUM)"
grep -nE "^uxcam_(version|checksum)" "$ROOT/RNUxcam.podspec"
grep -n "^let uxcamVersion" "$ROOT/Package.swift"
