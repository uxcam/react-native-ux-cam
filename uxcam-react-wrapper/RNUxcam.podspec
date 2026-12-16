require "json"
require_relative "ios/uxcam_ios_sdk"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# react-native-ux-cam installs on iOS through CocoaPods (this podspec) or through Swift Package
# Manager (Package.swift, for React Native 0.89+ apps that use SwiftPM autolinking).
#
# The UXCam iOS SDK release comes from Package.swift, so both install paths use the same SDK.
# This is the SHA-256 checksum of that release's UXCam.xcframework.zip: the checksum in
# uxcam-ios's Package.swift. scripts/update-ios-sdk.sh updates both.
uxcam_ios_sdk_version = RNUxcamIosSdk.version(__dir__)
uxcam_ios_sdk_sha256 = "051ce923c8bcbcca3d001763d1f2872ec12d1513bc53442d2344f26efa267500"

folly_compiler_flags = '-DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -Wno-comma -Wno-shorten-64-to-32'

Pod::Spec.new do |s|
  s.name         = "RNUxcam"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.description  = <<-DESC
                  RNUxcam - React Native wrapper for uxcam.com.
                   DESC
  s.homepage     = "https://github.com/uxcam/react-native-ux-cam"
  s.license      = "MIT"
  s.author       = { "author" => "author@uxcam.com" }
  # The UXCam iOS SDK supports iOS 15.0 and later from 3.13.0.
  s.platform     = :ios, "15.0"
  RNUxcamIosSdk.check_deployment_target!("15.0")
  s.source       = { :git => "https://github.com/uxcam/react-native-ux-cam", :tag => "v#{s.version}" }
  s.source_files = "ios/RNUxcam/**/*.{h,m,mm}"
  s.requires_arc = true
  s.static_framework = true

  # The UXCam pod on CocoaPods trunk stops at 3.12.0, so the SDK comes from the uxcam-ios GitHub
  # release: downloaded, checked and cached during pod install (see ios/uxcam_ios_sdk.rb).
  RNUxcamIosSdk.check_podfile!
  s.vendored_frameworks = RNUxcamIosSdk.install_xcframework(
    version: uxcam_ios_sdk_version,
    sha256: uxcam_ios_sdk_sha256,
    package_root: __dir__
  )
  # What the UXCam pod linked, and what uxcam-ios's Package.swift links.
  s.frameworks = "AVFoundation", "CoreGraphics", "CoreMedia", "CoreVideo", "CoreTelephony",
                 "MobileCoreServices", "QuartzCore", "Security", "SystemConfiguration", "WebKit"
  s.libraries = "z", "iconv", "c++"
  # The SDK contains Swift. As in the UXCam pod, let apps without Swift sources link the Swift
  # libraries.
  s.user_target_xcconfig = {
    "LIBRARY_SEARCH_PATHS" => "$(inherited) \"$(DEVELOPER_DIR)/Toolchains/XcodeDefault.xctoolchain/usr/lib/swift/$(PLATFORM_NAME)\" \"$(SDKROOT)/usr/lib/swift\""
  }

  if defined? install_modules_dependencies
    # Default React Native dependencies for 0.71 and above (new and legacy architecture)
    install_modules_dependencies(s)
  else
    s.dependency 'React-Core'

    if ENV['RCT_NEW_ARCH_ENABLED'] == '1' then
      # New Architecture on React Native 0.70 and older
      s.compiler_flags = folly_compiler_flags + " -DRCT_NEW_ARCH_ENABLED=1"
      s.pod_target_xcconfig    = {
        "HEADER_SEARCH_PATHS" => "\"$(PODS_ROOT)/boost\"",
        "CLANG_CXX_LANGUAGE_STANDARD" => "c++17"
      }

      s.dependency "React-Codegen"
      s.dependency "RCT-Folly"
      s.dependency "RCTRequired"
      s.dependency "RCTTypeSafety"
      s.dependency "ReactCommon/turbomodule/core"
    end
  end

end
