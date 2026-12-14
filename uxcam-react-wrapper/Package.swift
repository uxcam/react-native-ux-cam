// swift-tools-version: 6.0
import PackageDescription

// Swift Package Manager manifest for React Native's SwiftPM autolinking
// (react-native >= 0.89). This is the only iOS integration: react-native-ux-cam
// does not ship a podspec, and gets the UXCam iOS SDK from its Swift package
// (https://github.com/uxcam/uxcam-ios).
//
// The autolinker references this package from the app through the symlink
// build/generated/autolinking/libs/RNUxcam, and SwiftPM resolves the two React
// Native paths below relative to that symlink.

// Keep this equal to the UXCam iOS SDK release the wrapper is tested with;
// scripts/update-ios-sdk.sh <version> updates it.
let uxcamVersion: Version = "3.13.1"

// CocoaPods defined RCT_NEW_ARCH_ENABLED through install_modules_dependencies;
// without it the TurboModule code compiles out.
let defines: [(String, String)] = [
    ("RCT_NEW_ARCH_ENABLED", "1"),
]

let package = Package(
    name: "RNUxcam",
    platforms: [.iOS("15.1")],
    products: [
        .library(name: "RNUxcam", targets: ["RNUxcam"]),
    ],
    dependencies: [
        .package(name: "ReactNative", path: "../../../../xcframeworks"),
        .package(name: "React-GeneratedCode", path: "../../../ios"),
        .package(url: "https://github.com/uxcam/uxcam-ios", .upToNextMinor(from: uxcamVersion)),
    ],
    targets: [
        .target(
            name: "RNUxcam",
            dependencies: [
                .product(name: "ReactHeaders", package: "ReactNative"),
                .product(name: "ReactNativeHeaders", package: "ReactNative"),
                .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
                .product(name: "ReactAppHeaders", package: "React-GeneratedCode"),
                .product(name: "UXCam", package: "uxcam-ios"),
            ],
            path: "ios/RNUxcam",
            publicHeadersPath: ".",
            cSettings: defines.map { .define($0, to: $1) },
            cxxSettings: defines.map { .define($0, to: $1) } + [
                // Match the prebuilt React.framework's C++ ABI (DebugStringConvertible
                // is compiled out under NDEBUG).
                .define("DEBUG", .when(configuration: .debug)),
                .define("NDEBUG", .when(configuration: .release)),
            ],
            linkerSettings: [
                .linkedFramework("UIKit"),
                .linkedFramework("Foundation"),
            ]
        ),
    ],
    cxxLanguageStandard: .cxx20
)
