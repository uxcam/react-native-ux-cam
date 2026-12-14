# iOS: Swift Package Manager only

From `7.0.0`, `react-native-ux-cam` supports iOS only through **Swift Package Manager**, in the
same way as the UXCam iOS SDK, which ships only as a Swift package from
[`uxcam/uxcam-ios`](https://github.com/uxcam/uxcam-ios).

- **Needs** React Native **0.89 or later**, in SwiftPM mode (the default for new apps).
- **Needs** iOS 15.1 or later (React Native 0.89's minimum; the UXCam SDK needs 15.0).
- CocoaPods is not supported: `pod install` stops with an error. **`6.0.27` is the last version for
  CocoaPods apps** (see below).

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

Apps created before React Native 0.89, or with `--skip-spm`, still use CocoaPods. Move the app to
SwiftPM first:

1. Upgrade the app to React Native 0.89 or later.
2. Remove any `pod 'UXCam'` and `pod 'RNUxcam'` lines from `ios/Podfile`.
3. Set the app's iOS deployment target to 15.1 or later.
4. From the project root, run `npx react-native spm add --deintegrate`.
5. Build the app (`npx react-native run-ios`, or open the `.xcodeproj` in Xcode).

If another library the app uses still needs CocoaPods, stay on `react-native-ux-cam@6.0.27`
until it supports SwiftPM.

## Staying on CocoaPods

```sh
npm install react-native-ux-cam@6.0.27
```

`6.0.27` uses the CocoaPods `UXCam` pod (iOS SDK 3.12.0), which is the last UXCam pod; later SDK
releases ship only as a Swift package.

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
