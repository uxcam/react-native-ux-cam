// swift-tools-version: 6.0
import PackageDescription

// Swift Package Manager manifest for apps that use React Native's SwiftPM
// autolinking (react-native >= 0.89). Apps that use CocoaPods get the same
// sources from RNUxcam.podspec instead. Both install the UXCam iOS SDK from the
// uxcam-ios release (https://github.com/uxcam/uxcam-ios): here through its Swift
// package, in the podspec by downloading the same XCFramework zip.
//
// The autolinker references this package from the app through the symlink
// build/generated/autolinking/libs/RNUxcam, and SwiftPM resolves the two React
// Native paths below relative to that symlink.

// The UXCam iOS SDK release for both install paths: RNUxcam.podspec reads this
// line. scripts/update-ios-sdk.sh <version> updates it, and the checksum in the
// podspec.
let uxcamVersion: Version = "3.13.2"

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
