# UXCam for react-native


## Release Notes ##

Version | Changes
------- | ---------- 
Unreleased | Added AI text occlusion on iOS and Android: `OcclusionType.AITextOcclusion` and `UXAITextOcclusion`. Android apps must add `com.uxcam:uxcam-ai-text-occlusion`. See the [README](README.md#ai-text-occlusion).
6.1.1   | Updated iOS SDK to 3.13.2 <br/> iOS: fixed screen names, and masks set by screen name, staying on the previous screen after navigation. <br/> iOS: fixed `startNewSession` after a session closes in the background, opt-out handling, and a cleared user identity returning on the next session. <br/> iOS: fixed the build on React Native 0.65 to 0.68 with the old architecture.
6.1.0   | Updated iOS SDK to 3.13.1 and Android SDK to 3.14.0 <br/> iOS installs through CocoaPods or Swift Package Manager: with CocoaPods, `pod install` downloads the UXCam XCFramework from the [uxcam-ios](https://github.com/uxcam/uxcam-ios) GitHub release and checks its checksum; React Native 0.89+ apps in SwiftPM mode use `Package.swift`. No React Native version requirement. <br/> **iOS 15.0 or later is required** (the minimum of the UXCam iOS SDK 3.13). Remove any `pod 'UXCam'` line from the Podfile. <br/> iOS: fixed `optOutOfVideoRecording()`, and the module builds on React Native 0.89. See [IOS_INSTALL_GUIDE.md](IOS_INSTALL_GUIDE.md).
6.0.27  | Updated iOS SDK to 3.12.0 and Android SDK to 3.12.1
6.0.26  | Updated iOS SDK to 3.11.2 and Android SDK to 3.12.0
6.0.25  | Updated iOS SDK to 3.11.1 and Android SDK to 3.11.2
6.0.24  | Updated Android SDK to 3.11.0 <br/> Fixed Improved WebView Capture mapping on Android.
6.0.23  | Updated iOS SDK to 3.11.0 and Android to 3.10.10
6.0.22  | Updated iOS SDK to 3.10.2 and Android to 3.10.9 <br/> Improved WebView Capture.
6.0.21  | Updated iOS SDK to 3.10.1 and Android to 3.10.8
6.0.20  | Updated iOS SDK to 3.10.0 and Android to 3.10.7
6.0.19  | Updated iOS SDK to 3.8.4 and Android to 3.10.6
6.0.18  | Updated iOS SDK to 3.8.3 and Android to 3.10.5
6.0.17  | Updated iOS SDK to 3.8.2 and Android to 3.10.2
6.0.16  | Updated iOS SDK to 3.8.1 and Android to 3.10.0
6.0.15  | Updated iOS SDK to 3.7.12 and Android to 3.9.0
6.0.14  | Updated iOS SDK to 3.7.11 and Android to 3.8.14
6.0.13  | Updated iOS SDK to 3.7.10 and Android to 3.8.13
6.0.12  | Updated iOS SDK to 3.7.9 and Android to 3.8.12
6.0.11  | Updated iOS SDK to 3.7.8 and Android to 3.8.11
6.0.10 | Updated iOS SDK to 3.7.8 and Android to 3.8.10
6.0.9  | Updated iOS SDK to 3.7.5 and Android to 3.8.6
6.0.8  | Updated iOS SDK to 3.7.1 and Android to 3.8.2
6.0.7  | Updated iOS SDK to 3.6.26 and Android to 3.6.43
6.0.6  | Updated iOS SDK to 3.6.24 and Android to 3.6.41
6.0.5  | Fix nullable not mapping properly on iOS on RN 0.78
6.0.4  | Updated iOS SDK to 3.6.22 and Android to 3.6.38
6.0.3  | Updated iOS SDK to 3.6.21 and Android to 3.6.37
6.0.2  | Updated iOS SDK to 3.6.20 and Android to 3.6.36
6.0.1  | Updated iOS SDK to 3.6.17 and Android to 3.6.33
6.0.0  | Added support for new architecture
5.4.16 | Updated iOS SDK to 3.6.13 and Android to 3.6.26
5.4.15 | Updated iOS SDK to 3.6.11 and Android to 3.6.23
5.4.14 | Updated iOS SDK to 3.6.9 and Android to 3.6.21
5.4.13 | Updated iOS SDK to 3.6.7 and Android to 3.6.18, Updated minSdkVersion to 21 for Android
5.4.12 | Updated iOS SDK to 3.6.6 and Android to 3.6.16
5.4.11 | Updated iOS SDK to 3.6.5 and Android to 3.6.14
5.4.10 | Updated iOS SDK to 3.6.4
5.4.9 | Updated Android SDK to 3.6.13
5.4.8 | Updated Android to 3.6.8 and Remove JCenter dependency in Android
5.4.7 | Updated iOS SDK to 3.6.3 and Android to 3.6.7
5.4.6 | Updated iOS SDK to 3.6.2 and Android to 3.6.4
5.4.5 | Updated iOS SDK to 3.5.3 and Android to 3.6.0
5.4.4 | Updated Android SDK to 3.5.2, resolved react-native build issue in v0.7+
5.4.3	| Updated iOS SDK to 3.4.5 and Android to 3.5.1
5.4.2	| Updated iOS SDK to 3.4.3 and Android to 3.4.4
5.4.1	| Updated iOS SDK to 3.4.2 and Android to 3.4.3
5.4.0	| Updated iOS SDK to 3.4.1 and Android to 3.4.1 <br/> Add support for configuration and occlusion apis
5.3.4	| Examples updated the latest react-native versions <br/> Added Typescript example into this repo <br/> iOS SDK 3.3.9, Android SDK 3.3.7
5.3.3	| Adding interface to the missing method `disableCrashHandling` <br/> iOS SDK 3.3.5, Android SDK 3.3.6 <br/> Added a CHANGELOG

