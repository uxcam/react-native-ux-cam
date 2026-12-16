#!/usr/bin/env bash
# Point the wrapper at a UXCam iOS SDK release from https://github.com/uxcam/uxcam-ios.
#
#   scripts/update-ios-sdk.sh 3.13.1
#
# Sets the release in both iOS install paths:
#   - Package.swift (Swift Package Manager): uxcamVersion. RNUxcam.podspec reads it too.
#   - RNUxcam.podspec (CocoaPods): uxcam_ios_sdk_sha256, the SHA-256 checksum of the release's
#     UXCam.xcframework.zip, which pod install checks the downloaded zip against.
# The checksum is taken from the release's own Package.swift, and checked against the zip.
set -euo pipefail

VERSION="${1:?usage: $0 <uxcam-ios version, e.g. 3.13.1>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="https://github.com/uxcam/uxcam-ios"

git ls-remote --exit-code --tags "$REPO" "refs/tags/$VERSION" >/dev/null \
  || { echo "uxcam-ios has no release tag $VERSION" >&2; exit 1; }

CHECKSUM="$(curl -fsSL "https://raw.githubusercontent.com/uxcam/uxcam-ios/$VERSION/Package.swift" \
  | sed -n 's/^let checksum = "\([0-9a-f]\{64\}\)"$/\1/p')"
[ -n "$CHECKSUM" ] || { echo "Could not read the checksum from uxcam-ios $VERSION Package.swift" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL --retry 3 -o "$TMP/UXCam.xcframework.zip" "$REPO/releases/download/$VERSION/UXCam.xcframework.zip"
ACTUAL="$(shasum -a 256 "$TMP/UXCam.xcframework.zip" | cut -d' ' -f1)"
[ "$ACTUAL" = "$CHECKSUM" ] \
  || { echo "UXCam.xcframework.zip of $VERSION is $ACTUAL, but uxcam-ios Package.swift says $CHECKSUM" >&2; exit 1; }

sed -i.bak "s/^let uxcamVersion: Version = \".*\"/let uxcamVersion: Version = \"$VERSION\"/" "$ROOT/Package.swift"
sed -i.bak "s/^uxcam_ios_sdk_sha256 = \".*\"/uxcam_ios_sdk_sha256 = \"$CHECKSUM\"/" "$ROOT/RNUxcam.podspec"
rm -f "$ROOT/Package.swift.bak" "$ROOT/RNUxcam.podspec.bak"

echo "UXCam iOS SDK -> $VERSION"
grep -n "^let uxcamVersion" "$ROOT/Package.swift"
grep -n "^uxcam_ios_sdk_sha256" "$ROOT/RNUxcam.podspec"
