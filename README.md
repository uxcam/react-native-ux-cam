# react-native-ux-cam

## Installation

```bash
# Yarn
yarn add react-native-ux-cam

# NPM
npm i react-native-ux-cam
```

On iOS, `react-native-ux-cam` supports **Swift Package Manager only**, like the UXCam iOS SDK
([uxcam/uxcam-ios](https://github.com/uxcam/uxcam-ios)). It needs **React Native 0.89 or later** in SwiftPM
mode (the default for new apps) and iOS 15.1 or later. React Native's SwiftPM autolinking adds the module and
the UXCam SDK; there is no `pod install` step and no `pod 'UXCam'` line. See the
[iOS SPM guide](uxcam-react-wrapper/SPM_INSTALL_GUIDE.md).

### CocoaPods apps

From `7.0.0`, `react-native-ux-cam` does not support CocoaPods (`pod install` stops with an error).
**`6.0.27` is the last version for CocoaPods apps** (it uses the CocoaPods `UXCam` pod):

```bash
npm install react-native-ux-cam@6.0.27
```

To upgrade from `6.x` to `7.0.0`, move the app to SwiftPM:

1. Upgrade the app to React Native 0.89 or later.
2. Remove any `pod 'UXCam'` and `pod 'RNUxcam'` lines from `ios/Podfile`.
3. Set your app's iOS deployment target to 15.1 or later.
4. Run `npx react-native spm add --deintegrate`, then build the app.

### Android

The Android SDK (`com.uxcam:uxcam`) is published to Maven Central and to UXCam's own Maven repository. Gradle normally resolves it from
Maven Central, but if your build fails with `Could not find com.uxcam:uxcam:<version>` (for example when a release has not reached
Maven Central yet, or your Gradle setup restricts repositories) add UXCam's repository to your app:

**Bare React Native** — `android/build.gradle`:

```groovy
allprojects {
    repositories {
        // ...
        maven { url 'https://sdk.uxcam.com/android/' }
    }
}
```

**Expo** — `app.json` / `app.config.js`, then run `npx expo prebuild`:

```json
[
  "expo-build-properties",
  {
    "android": {
      "extraMavenRepos": ["https://sdk.uxcam.com/android/"]
    }
  }
]
```

## Usage

```javascript
import RNUxcam from 'react-native-ux-cam';

RNUxcam.optIntoVideoRecording(); // Add this line to enable screen recordings
const configuration = {
    userAppKey: 'YOUR API KEY',
    /*
        disable advanced gestures if you're having issues with
        swipe gestures and touches during app interaction
    */
    // enableAdvancedGestureRecognition: false
}
RNUxcam.startWithConfiguration(configuration);
```

# Example apps

A simple Javascript based example app (React Native 0.81, CocoaPods) is in the [UXCamReactExample](UXCamReactExample/) folder.  
A very simple Typescript example (React Native 0.80, CocoaPods) is in the [UXCamReactExample-Typescript](UXCamReactExample-Typescript/) folder.  
The same Javascript example on React Native 0.89 with Swift Package Manager (the setup 7.0.0 needs) is in the [UXCamReactExample-SPM](UXCamReactExample-SPM/) folder.

The CocoaPods examples stay for checking issues reported against released versions (6.0.x).

For more detailed example using react-navigation, see [UXCam-demo-chat-app](https://github.com/uxcam/UXCam-demo-app)

## Setup

`yarn install`

`yarn add react-native-ux-cam`

### or if adding locally

`yarn add file:/path-to-uxcam-plugin`

## Add the key from UXCam to App.js file
`const configuration = {
    userAppKey: 'YOUR API KEY',
}
RNUxcam.startWithConfiguration(configuration);
`

## Running

### Android

`react-native run-android`

### iOS

`react-native run-ios` (it syncs the Swift packages, including the UXCam iOS SDK, before it builds)

# Manual Installation

## Setup

```bash
# Yarn
yarn add react-native-ux-cam

# NPM
npm i react-native-ux-cam
```

### iOS

React Native's SwiftPM autolinking adds `RNUxcam` from its `Package.swift`; there is no manual iOS setup.
Set the app's minimum iOS version to 15.1 or later, then run `npx react-native spm` (or build the app).

### Android

1. Go to `android/settings.gradle` add `include ':react-native-ux-cam'`
   and on the following line
   add `project(':react-native-ux-cam').projectDir = new File(rootProject.projectDir, '../node_modules/react-native-ux-cam/android')`

2. Go to `android/app/build.gradle`
   add `compile project(':react-native-ux-cam')` under dependencies.

3. Go to `android/app/src/main/java/<path-to-main-application>/MainApplication.java` and
   add `import com.uxcam.RNUxcamPackage;`

4. Add `packages.add(new RNUxcamPackage());` inside `getPackages()` before return statement.

## Usage

```js
// Import UXCam.
import RNUxcam from 'react-native-ux-cam';

// Add this line to enable screen recordings
RNUxcam.optIntoVideoRecording();

// Initialize using your app key.

const configuration = {
    userAppKey: 'YOUR API KEY',
    /*
        disable advanced gestures if you're having issues with
        swipe gestures and touches during app interaction
    */
    // enableAdvancedGestureRecognition: false
}
RNUxcam.startWithConfiguration(configuration);
```

## Release

1. Create a release branch from `develop` named `release/v<version>`, for example `release/v6.0.18`.
2. Update Android SDK version on `uxcam-react-wrapper/android/build.gradle`.
3. Update iOS SDK version on `uxcam-react-wrapper/Package.swift` (`scripts/update-ios-sdk.sh <version>`).
4. Update plugin version on `uxcam-react-wrapper/package.json`, `uxcam-react-wrapper/android/src/main/java/com/uxcam/RNUxcamModuleImpl.java` and `uxcam-react-wrapper/ios/RNUxcam/RNUxcam.mm`.
5. Update `uxcam-react-wrapper/CHANGELOG.md`.
6. Open a PR from `release/v<version>` into `main`; the release-readiness workflow validates npm, Git tag and GitHub Release availability.
7. Merge the PR into `main`; the workflow automatically merges the release commit back into `develop`.
8. Tag the `main` merge commit as `v<version>` and push the tag.
9. The tag workflow publishes to npm, creates the GitHub Release and notifies Slack.
10. NB: If publishing a beta version then update the GitHub Action publish command to use the intended npm dist-tag.

## History

This is an updated way of integrating the UXCam SDK react-native following on from the original work by Mark
Miyashita (https://github.com/negativetwelve) without whom this would have all been much harder!
