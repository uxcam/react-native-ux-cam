// swift-tools-version:5.9
//
// Placeholder for a future SwiftPM-only setup. It does NOT work yet: React Native does
// not ship its core as a Swift package, so ios/RNUxcam cannot find its <React/...>
// headers. Apps should keep installing this module through CocoaPods (RNUxcam.podspec),
// which already gets the UXCam SDK from the Swift package release. See SPM_INSTALL_GUIDE.md.
import PackageDescription

// Keep this equal to uxcam_version in RNUxcam.podspec.
let uxcamVersion: Version = "3.12.0"

let package = Package(
    name: "RNUxcam",
    platforms: [.iOS(.v15)],  // the SPM-only UXCam SDK needs iOS 15
    products: [
        .library(name: "RNUxcam", targets: ["RNUxcam"])
    ],
    dependencies: [
        .package(url: "https://github.com/uxcam/uxcam-ios", .upToNextMinor(from: uxcamVersion))
        // TODO: add React Native's core Swift package here once React Native publishes one.
    ],
    targets: [
        .target(
            name: "RNUxcam",
            dependencies: [
                .product(name: "UXCam", package: "uxcam-ios")
            ],
            path: "ios/RNUxcam"
        )
    ]
)
