# UXCamReactExample-SPM

The [UXCamReactExample](../UXCamReactExample) demo on **React Native 0.89**, with iOS
dependencies through **Swift Package Manager only** (no CocoaPods). It uses the local
`react-native-ux-cam` from [`../uxcam-react-wrapper`](../uxcam-react-wrapper)
(6.1.1, through its `Package.swift`) and the UXCam iOS SDK 3.13.2 from
[uxcam-ios](https://github.com/uxcam/uxcam-ios).

`UXCamReactExample` and `UXCamReactExample-Typescript` use CocoaPods, the other way
`react-native-ux-cam` installs on iOS.

## Run

```sh
npm install          # also applies patches/ (postinstall: patch-package)
npm start            # Metro
npm run ios          # syncs Swift packages, builds and runs on a simulator
```

Or open `ios/UXCamReactExampleSPM.xcodeproj` in Xcode. There is no workspace and no
`pod install`. Set your UXCam app key in `App.js` (`userAppKey`).

After adding or removing a native dependency, run `npx react-native spm` (or just build
again: the build re-syncs packages and asks for one more build when they changed).

## Differences from UXCamReactExample

- **Video screen uses `react-native-webview`, not `react-native-video`.**
  react-native-video mixes Swift and Objective-C in one target, which SwiftPM cannot build,
  so the screen plays the video with an HTML `<video>` in a WebView. The old video URL
  (`d23dyxeqlo5psv.cloudfront.net`) now returns 403, so it uses a
  [test-videos.co.uk](https://test-videos.co.uk) Big Buck Bunny clip.
- **`patches/`**: `react-native-image-picker` and `react-native-webview` ship no
  `Package.swift`. The patches add the ones made by `npx react-native spm scaffold`, plus:
  - `swiftpmConfig.name` in each package.json, so autolinking names the module the same way
    whether or not CocoaPods can read the podspec;
  - image-picker: links `PhotosUI` (for `PHPickerViewController`) and imports its codegen
    header as `<RNImagePickerSpec/RNImagePickerSpec.h>`.

  Both libraries are pinned to the exact versions the patches were made against. To upgrade
  one, bump it, delete its `Package.swift` and patch, run `npx react-native spm scaffold`,
  redo the changes above and `npx patch-package <name> --exclude 'a^'` (the `--exclude`
  keeps the package.json change in the patch).
- **`metro.config.js`** watches `../uxcam-react-wrapper` and resolves its `react` and
  `react-native` imports from this app's `node_modules`.

`ios/Podfile` is left by React Native's SwiftPM migration so that `npx react-native spm deinit`
can go back to CocoaPods; it is not used. After `npx react-native spm deinit`, `pod install`
installs `react-native-ux-cam` through its podspec instead, with the same UXCam iOS SDK.
