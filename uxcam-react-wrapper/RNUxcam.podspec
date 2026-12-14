# react-native-ux-cam supports iOS through Swift Package Manager only (see Package.swift).
#
# This file is NOT a CocoaPods integration. It exists because React Native's autolinking
# (@react-native-community/cli-config-apple) only treats a dependency as having iOS code when
# it finds a .podspec, even in SwiftPM mode. React Native's SwiftPM autolinking then uses
# Package.swift and never evaluates this file (swiftpmConfig.name in package.json names the
# package).
#
# When a CocoaPods app evaluates it during `pod install`, it stops with instructions.
package = JSON.parse(File.read(File.join(__dir__, "package.json")))

raise "[RNUxcam] react-native-ux-cam #{package['version']} supports iOS through Swift Package Manager only " \
      "and cannot be installed with CocoaPods. Move the app to SwiftPM (React Native 0.89+: " \
      "`npx react-native spm add --deintegrate`), or stay on react-native-ux-cam@6.0.27 for CocoaPods. " \
      "See https://github.com/uxcam/react-native-ux-cam/blob/main/uxcam-react-wrapper/SPM_INSTALL_GUIDE.md"
