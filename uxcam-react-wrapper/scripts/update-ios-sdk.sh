#!/usr/bin/env bash
# Point the wrapper at a UXCam iOS SDK release from https://github.com/uxcam/uxcam-ios.
#
#   scripts/update-ios-sdk.sh 3.13.1
#
# Checks that the release tag exists, then sets uxcamVersion in Package.swift. SwiftPM
# verifies the XCFramework checksum from that release's own Package.swift.
set -euo pipefail

VERSION="${1:?usage: $0 <uxcam-ios version, e.g. 3.13.1>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="https://github.com/uxcam/uxcam-ios"

git ls-remote --exit-code --tags "$REPO" "refs/tags/$VERSION" >/dev/null \
  || { echo "uxcam-ios has no release tag $VERSION" >&2; exit 1; }

sed -i.bak "s/^let uxcamVersion: Version = \".*\"/let uxcamVersion: Version = \"$VERSION\"/" "$ROOT/Package.swift"
rm -f "$ROOT/Package.swift.bak"

echo "UXCam iOS SDK -> $VERSION"
grep -n "^let uxcamVersion" "$ROOT/Package.swift"
