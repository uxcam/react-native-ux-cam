# iOS: Swift Package Manager only

From `7.0.0`, `react-native-ux-cam` supports iOS only through **Swift Package Manager**, in the
same way as the UXCam iOS SDK, which ships only as a Swift package from
[`uxcam/uxcam-ios`](https://github.com/uxcam/uxcam-ios).

- **Needs** React Native **0.89 or later**, in SwiftPM mode (the default for new apps), on iOS and
  Android. `package.json` declares `react-native >= 0.89.0` as a peer dependency.
- **Needs** iOS 15.1 or later (React Native 0.89's minimum; the UXCam SDK needs 15.0).
- CocoaPods is not supported: `pod install` stops with an error.
- Apps on React Native **0.88 or earlier** use **`6.0.27`** (CocoaPods). See
  [Older React Native versions](#older-react-native-versions-088-and-earlier).

## Which version to use

| Your app | Use | iOS dependencies |
|---|---|---|
| React Native 0.89+ with SwiftPM (default for new 0.89 apps) | `react-native-ux-cam` 7.x | Swift Package Manager |
| React Native 0.89+ still on CocoaPods (`--skip-spm`, or upgraded without migrating) | Move the iOS project to SwiftPM, then 7.x. `6.0.27` does not build with React Native 0.89 | Swift Package Manager |
| React Native 0.88 or earlier | `react-native-ux-cam@6.0.27` | CocoaPods |

The same applies to Expo apps: what counts is the React Native version and whether `ios/` uses a
`Podfile` (CocoaPods) or SwiftPM.

### Why React Native 0.89

- **SwiftPM autolinking.** React Native 0.89 sets up new apps with SwiftPM and autolinks libraries
  that ship a `Package.swift`. 7.x's `Package.swift` is written for 0.89's layout: its React Native
  header packages and the app's generated code package.
- **A React Native API change.** React Native 0.89 declares `surfacePresenter` only on
  `RCTBridgeProxy`; up to 0.88 it was also on `RCTBridge`. 7.x reads it from `RCTBridgeProxy`.
  `6.0.27` reads it from `RCTBridge`, so it does not compile with React Native 0.89, with or
  without CocoaPods.
- **npm enforces it.** Installing 7.x in an app on React Native 0.88 or earlier fails with
  `ERESOLVE … peer react-native@">=0.89.0"` (yarn prints a peer dependency warning). Don't force it
  with `--legacy-peer-deps` or `--force`: the iOS project would not build.

`RNUxcam.podspec` is still in the package, but only because React Native's autolinking finds
iOS modules by their podspec, even in SwiftPM mode. It installs nothing: SwiftPM autolinking uses
`Package.swift`, and CocoaPods stops with instructions when it reads the podspec.

## Install

```sh
npm install react-native-ux-cam
npx react-native spm   # or just build: run-ios / build-ios / Xcode sync Swift packages for you
```

React Native's SwiftPM autolinking finds `react-native-ux-cam`, uses its `Package.swift`, and
Xcode resolves the `uxcam-ios` Swift package on the first build. You don't add UXCam yourself.

To check that it worked:
- The autolinking log shows `Self-managed: RNUxcam → … (using its own Package.swift)`.
- In Xcode, **Package Dependencies** lists `uxcam-ios` (`UXCam`).

Native code in the app can `import UXCam` (Swift) or `#import <UXCam/UXCam.h>` (Objective-C).
If the app target also adds the `uxcam-ios` package itself, SwiftPM resolves both to one copy, so
there is no duplicate. Do **not** add the old `uxcam-ios-sdk` package: it provides the same
`UXCam` module and the app would link two copies.

## Moving an existing CocoaPods app to SwiftPM

Apps created before React Native 0.89, or with `--skip-spm`, still use CocoaPods. Upgrade React
Native and `react-native-ux-cam` together: `6.0.27` does not build with React Native 0.89, and 7.x
does not install on React Native 0.88 or earlier.

1. Upgrade the app to React Native 0.89 or later.
2. Install 7.x: `npm install react-native-ux-cam@^7.0.0`.
3. Remove any `pod 'UXCam'` and `pod 'RNUxcam'` lines from `ios/Podfile`.
4. Set the app's iOS deployment target to 15.1 or later.
5. From the project root, run `npx react-native spm add --deintegrate`.
6. Build the app (`npx react-native run-ios`, or open the `.xcodeproj` in Xcode).

Other native libraries need SwiftPM support too. A library without a `Package.swift` stops
autolinking with `Package.swift is missing`; `npx react-native spm scaffold` can generate one,
which you keep with `patch-package`. Libraries that mix Swift and Objective-C in one target cannot
be built by SwiftPM. If the app needs such a library, it has to stay on React Native 0.88 or earlier
with `6.0.27` until the library supports SwiftPM. The
[UXCamReactExample-SPM](../UXCamReactExample-SPM) app shows both cases.

## Older React Native versions (0.88 and earlier)

Use `6.0.27`, with CocoaPods as before:

```sh
npm install react-native-ux-cam@^6.0.27
cd ios && pod install
```

- `^6.0.27` never moves to 7.x, so `npm update` keeps the app on a version that builds.
- `6.0.27` uses the CocoaPods `UXCam` pod (iOS SDK 3.12.0), which is the last UXCam pod. Later iOS
  SDK releases ship only as a Swift package and reach React Native apps only through 7.x.
- It needs React Native 0.60 or later.
- To move to 7.x later, follow [Moving an existing CocoaPods app to SwiftPM](#moving-an-existing-cocoapods-app-to-swiftpm).

## For maintainers: updating the SDK version

```sh
scripts/update-ios-sdk.sh 3.13.1
```

The script checks that `uxcam-ios` has that release tag and sets `uxcamVersion` in
`Package.swift`. SwiftPM checks the XCFramework against the checksum in that release's own
`Package.swift`.

`Package.swift` refers to React Native through paths that are relative to the app's
`build/generated/autolinking/libs/RNUxcam` symlink (`../../../../xcframeworks` and
`../../../ios`). Keep these in step with React Native's SwiftPM layout when upgrading
React Native, and keep `swiftpmConfig.name` in `package.json` equal to the package name `RNUxcam`.
Keep `RNUxcam.podspec` as the stub that raises: without a podspec, autolinking ignores the iOS
module.
