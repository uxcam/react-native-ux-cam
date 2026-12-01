# react-native-ux-cam

## Installation
`$yarn add file:/path-to-the-uxcam-react-wrapper`

For iOS, you will need to update pod as well:

`cd ios && pod update && cd ..`

The UXCam iOS SDK now ships through Swift Package Manager
([uxcam/uxcam-ios](https://github.com/uxcam/uxcam-ios)) and needs **iOS 15.0+**. `pod install` downloads it for
you, so you don't need a `pod 'UXCam'` line. To use a Swift package dependency instead, see the
[iOS SPM guide](SPM_INSTALL_GUIDE.md).

>From 7.0.0 the CocoaPods `UXCam` pod is no longer supported. **6.0.27 is the last version that uses it**
(`npm install react-native-ux-cam@6.0.27`). When upgrading, remove any `pod 'UXCam'` line from `ios/Podfile`
and run `pod install`; see [CocoaPods `UXCam` pod removed](SPM_INSTALL_GUIDE.md#cocoapods-uxcam-pod-removed).

>Starting from 5.3.0, we no longer support project with react native version <0.60.0. Use manual linking for older version to add [UXCam](https://github.com/uxcam/ios-sdk/raw/main/UXCam.xcframework.zip) to your project.

>iOS 15.0 is the lowest supported version, which matches the default minimum for React Native 0.76 and later.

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
# For testing example app
## Setup
`yarn install`

`yarn add react-native-ux-cam`
### or if adding locally
`yarn add file:/path-to-uxcam-plugin`

## Add the key from UXCam to App.js file

## Running
`react-native run-android`

`react-native run-ios`


## History
This is an updated way of integrating the UXCam SDK react-native following on from the original work by Mark Miyashita (https://github.com/negativetwelve) without whom this would have all been much harder!
