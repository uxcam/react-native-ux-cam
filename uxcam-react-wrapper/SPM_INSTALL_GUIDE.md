# iOS: UXCam SDK and Swift Package Manager

The UXCam iOS SDK ships only as a Swift package from
[`uxcam/uxcam-ios`](https://github.com/uxcam/uxcam-ios); it is no longer published to
CocoaPods trunk, and it needs **iOS 15.0 or later**. You keep installing `react-native-ux-cam`
the usual way: React Native autolinks it through CocoaPods (`RNUxcam.podspec`). What changes is how the podspec gets the UXCam SDK.

## Default: nothing to change

Run `pod install` as usual. The podspec downloads `UXCam.xcframework.zip` from the matching
`uxcam-ios` GitHub release, which is the same file the Swift package uses. It checks the file
against the checksum published in that release's `Package.swift` and links it into the app.

- You do not need a `UXCam` pod from CocoaPods trunk.
- It works with static libraries, `use_frameworks!` and Expo prebuild.
- The download happens once per SDK version and is stored in
  `node_modules/react-native-ux-cam/ios/`. `pod install` fails if the checksum does not match.
- Set your app's iOS deployment target to 15.0 or later. React Native 0.76 and later already
  default to 15.1.

## Option: a Swift package dependency (`UXCAM_IOS_SDK_SOURCE=spm`)

If your app already gets its iOS dependencies through Swift Package Manager, you can add
`uxcam-ios` as a real Swift package. This uses React Native's `spm_dependency` helper:

- **Needs** React Native 0.75 or later.
- **Recommended:** dynamic frameworks (`USE_FRAMEWORKS=dynamic`, or
  `use_frameworks! :linkage => :dynamic` in the `Podfile`). With static linking React Native
  warns that the linker may fail.

```sh
cd ios
rm -rf Pods Podfile.lock        # clear the previous setup when switching
UXCAM_IOS_SDK_SOURCE=spm USE_FRAMEWORKS=dynamic pod install
```

To check that it worked:
- The `pod install` log shows `[SPM] Adding SPM dependency on product ["UXCam"]`.
- `UXCam` does not appear in `ios/Podfile.lock`.
- On the first build, Xcode resolves the `uxcam-ios` package.

> Set `UXCAM_IOS_SDK_SOURCE=spm` on **every** `pod install`, both locally and in CI.
> CocoaPods cannot remember an environment variable per project. If you run `pod install`
> without it, you go back to the default setup.

Do not also add `uxcam-ios`, or the older `uxcam-ios-sdk` package, to the app target yourself.
Both provide the same `UXCam` module, so you would get duplicate symbols.

## CocoaPods `UXCam` pod removed

From `7.0.0`, `react-native-ux-cam` no longer uses the `UXCam` pod from CocoaPods trunk, and
the `UXCAM_IOS_SDK_SOURCE=cocoapods` mode is gone (`pod install` stops with an error if it is
set). **`6.0.27` is the last version that uses the CocoaPods `UXCam` pod.** To stay on it:

```sh
npm install react-native-ux-cam@6.0.27
```

Upgrading from `6.x` to `7.0.0`:

1. Remove any `pod 'UXCam'` line from `ios/Podfile`.
2. Stop setting `UXCAM_IOS_SDK_SOURCE=cocoapods` locally and in CI.
3. Set the app's iOS deployment target to 15.0 or later.
4. Run `cd ios && pod install`. The old `UXCam` pod drops out of `Podfile.lock`.

## Only one UXCam framework

An app must link exactly one copy of UXCam. Before adding the SDK, `pod install` looks for other
copies the app already adds and responds as follows:

| The app already has | What `pod install` does |
| --- | --- |
| `pod 'UXCam'` in the `Podfile` | Stops with an error: remove `pod 'UXCam'` (the CocoaPods pod is no longer supported). |
| The `uxcam-ios` Swift package linked to the app target | Stops with an error. Remove the package from the target, or use `UXCAM_IOS_SDK_SOURCE=spm` so both use the same package. |
| The old `uxcam-ios-sdk` Swift package linked to the app target | Stops with an error. Remove it. The old and new packages provide the same `UXCam` module. |

When you remove your own `pod 'UXCam'` or Swift package, native code in the app can still use
`#import <UXCam/UXCam.h>` or `import UXCam`, because `react-native-ux-cam` exposes the framework
to the app target. The next `pod install` takes the old `UXCam` pod out of `Podfile.lock` on
its own.

The check reads the `Podfile` and the app's `.xcodeproj` files. It cannot see a third-party pod
that pulls in `UXCam` indirectly. Such a pod would link a second copy of UXCam; stay on
`6.0.27` until that pod moves to Swift Package Manager.

## A fully SwiftPM setup (no CocoaPods)

`Package.swift` in this package is a placeholder for the future and **cannot be used yet**.
React Native does not publish its core as a Swift package, so this native module cannot find
the `<React/...>` headers it needs without CocoaPods.

## For maintainers: updating the SDK version

```sh
scripts/update-ios-sdk.sh 3.13.0
```

The script reads the checksum from that `uxcam-ios` release's `Package.swift`. It downloads the
release asset to confirm the checksum, then updates `uxcam_version`/`uxcam_checksum` in
`RNUxcam.podspec` and `uxcamVersion` in `Package.swift`.
