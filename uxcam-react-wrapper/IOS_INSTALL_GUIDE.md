# iOS installation

From `6.1.0`, `react-native-ux-cam` installs on iOS with **CocoaPods** or with **Swift Package
Manager** (SwiftPM), on any React Native version that the package supports. Both install the UXCam
iOS SDK from the [uxcam-ios](https://github.com/uxcam/uxcam-ios) release, 3.13.2 in this release:
CocoaPods installs exactly that release, and SwiftPM also accepts later 3.13.x patch releases. You
don't add UXCam to the app yourself.

**Requirement:** iOS 15.0 or later, the minimum of the UXCam iOS SDK from 3.13.0.

Which one your app uses:
- **CocoaPods:** apps with an `ios/Podfile`. This covers every app on React Native 0.88 or older,
  and 0.89+ apps created with `--skip-spm` or upgraded from an older version.
- **SwiftPM:** React Native 0.89+ apps in SwiftPM mode, the default for new apps.

## CocoaPods

```sh
npm install react-native-ux-cam
cd ios && pod install
```

The UXCam pod on CocoaPods trunk stops at 3.12.0, so during `pod install` the
`react-native-ux-cam` podspec gets the SDK from the uxcam-ios GitHub release:

1. It downloads `UXCam.xcframework.zip` (about 36 MB) from the release, once per SDK version. This
   is the file that the uxcam-ios Swift package uses too.
2. It checks the zip against the release's SHA-256 checksum, and stops if they differ.
3. It keeps the zip in `~/Library/Caches/react-native-ux-cam/<version>/`, so later installs and
   other apps don't download it again.
4. It unpacks the XCFramework into `node_modules/react-native-ux-cam/ios/Frameworks/<version>/`
   and links it into the app.

`pod install` prints `[RNUxcam] Downloading the UXCam iOS SDK …` when it downloads.

### Upgrading from 6.0.x

- **Remove `pod 'UXCam'` from `ios/Podfile`**, if it is there. The app would link two copies of
  the SDK, so `pod install` stops with instructions while the line is there.
- **Set iOS 15.0 or later.** React Native 0.75 and older default to iOS 13.4 or lower. If the
  Podfile sets a lower version, `pod install` stops and says so. Set it in `ios/Podfile`:

  ```ruby
  platform :ios, '15.0'
  ```

  and set **iOS Deployment Target** to 15.0 or later for the app target in Xcode.
- Run `cd ios && pod install`.

### Builds that cannot download from GitHub

On CI, offline, or behind a proxy, set these environment variables when you run `pod install`:

| Variable | Effect |
| --- | --- |
| `UXCAM_IOS_SDK_ZIP` | Path to a downloaded `UXCam.xcframework.zip`, used instead of downloading it. |
| `UXCAM_IOS_SDK_URL` | URL to download the zip from instead of GitHub, such as an internal mirror. |
| `UXCAM_IOS_SDK_CACHE_DIR` | Cache directory instead of `~/Library/Caches/react-native-ux-cam`. On CI, cache it between builds. |

Whichever way the zip arrives, `pod install` checks it against the checksum. The zip for a release
is at `https://github.com/uxcam/uxcam-ios/releases/download/<version>/UXCam.xcframework.zip`.

`pod install` needs write access to `node_modules/react-native-ux-cam`, where it unpacks the SDK.

## Swift Package Manager (React Native 0.89+)

```sh
npm install react-native-ux-cam
npx react-native spm   # or build the app: run-ios, build-ios and Xcode sync Swift packages
```

React Native's SwiftPM autolinking uses the package's `Package.swift`, and Xcode resolves the
`uxcam-ios` Swift package on the first build. There is no `pod install` step.

To check that it worked:
- The autolinking log shows `Self-managed: RNUxcam → … (using its own Package.swift)`.
- In Xcode, **Package Dependencies** lists `uxcam-ios` (`UXCam`).

Do not add the old `uxcam-ios-sdk` package: it provides the same `UXCam` module, and the app would
link two copies.

## Switching between CocoaPods and SwiftPM

`react-native-ux-cam` needs no change either way.

- **CocoaPods to SwiftPM** (React Native 0.89+): remove any `pod 'UXCam'` line from
  `ios/Podfile`, run `npx react-native spm add --deintegrate`, then build the app.
- **SwiftPM back to CocoaPods:** run `npx react-native spm deinit`, then `cd ios && pod install`.

## For maintainers: updating the SDK version

```sh
scripts/update-ios-sdk.sh 3.13.2
```

The script sets the release in both install paths:
- `uxcamVersion` in `Package.swift`. `RNUxcam.podspec` reads it from there.
- `uxcam_ios_sdk_sha256` in `RNUxcam.podspec`, the checksum that `pod install` checks the zip
  against. The script takes it from the release's own `Package.swift` and checks it against the zip.

The release workflow checks that the podspec checksum matches the uxcam-ios release.

`Package.swift` refers to React Native through paths that are relative to the app's
`build/generated/autolinking/libs/RNUxcam` symlink (`../../../../xcframeworks` and
`../../../ios`). Keep these in step with React Native's SwiftPM layout when upgrading
React Native, and keep `swiftpmConfig.name` in `package.json` equal to the package name `RNUxcam`.
