package = JSON.parse(File.read(File.join(__dir__, "package.json")))

folly_compiler_flags = '-DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -Wno-comma -Wno-shorten-64-to-32'

# UXCam iOS SDK.
#
# The SDK is moving off CocoaPods: new releases ship only as a Swift package from
# https://github.com/uxcam/uxcam-ios. Keep the version and checksum below equal to
# that release's Package.swift; scripts/update-ios-sdk.sh <version> updates both.
uxcam_version  = '3.12.0'
uxcam_checksum = 'b123fd0749866210f69de633272e2ab3a57d24ddf194d9741fe3df45d50c9c93'
uxcam_spm_url  = 'https://github.com/uxcam/uxcam-ios'

# How the SDK gets into the app. Set UXCAM_IOS_SDK_SOURCE when running `pod install`:
#   binary    (default) Download the XCFramework attached to the uxcam-ios release, which is
#             the same file the Swift package uses. The pod checks its checksum and links it.
#             Needs no CocoaPods trunk pod and works with any linkage or React Native version.
#   spm       Add uxcam-ios as a Swift package through React Native's spm_dependency
#             (React Native 0.75+, best with USE_FRAMEWORKS=dynamic).
#   cocoapods Old setup: the `UXCam` pod from CocoaPods trunk. Works only while trunk still
#             has the version pinned above.
uxcam_source_env = ENV['UXCAM_IOS_SDK_SOURCE'].to_s.strip.downcase
uxcam_source     = uxcam_source_env.empty? ? 'binary' : uxcam_source_env
unless %w[binary spm cocoapods].include?(uxcam_source)
  raise "[RNUxcam] UXCAM_IOS_SDK_SOURCE must be one of binary, spm or cocoapods (got '#{uxcam_source}')"
end

# The app must end up with exactly one UXCam framework. Look for other ways the app might
# already add UXCam. Read the files as plain text: React Native autolinking evaluates this
# podspec while the Podfile is still being evaluated, so asking CocoaPods for the parsed
# Podfile here would make it evaluate the Podfile again.
uxcam_app_root = (Pod::Config.instance.installation_root rescue nil) || Pathname.pwd
uxcam_app_pod = begin
  File.read(File.join(uxcam_app_root, 'Podfile')).each_line.any? { |l| l =~ /^\s*pod\s+['"]UXCam(\/[^'"]*)?['"]/ }
rescue ::StandardError  # bare StandardError is Pod::StandardError inside a podspec
  false
end
uxcam_app_package = begin
  Dir.glob(File.join(uxcam_app_root, '*.xcodeproj', 'project.pbxproj')).map do |pbx|
    File.read(pbx)[%r{repositoryURL = "?[^";]*github\.com[/:]uxcam/(uxcam-ios(?:-sdk)?)(?:\.git)?"?;}, 1]
  end.compact.first
rescue ::StandardError  # bare StandardError is Pod::StandardError inside a podspec
  nil
end

if uxcam_app_package
  if uxcam_app_package == 'uxcam-ios-sdk'
    raise "[RNUxcam] Your Xcode project links the old uxcam-ios-sdk Swift package. react-native-ux-cam " \
          "already provides UXCam, so remove that package from the app target (native code can still " \
          "`import UXCam`). If you need it in the app target, replace it with https://github.com/uxcam/uxcam-ios " \
          "and run pod install with UXCAM_IOS_SDK_SOURCE=spm"
  elsif uxcam_source != 'spm' || uxcam_app_pod
    raise "[RNUxcam] Your Xcode project already links the uxcam-ios Swift package, so a second UXCam " \
          "would be linked. Either remove the package from the app target (react-native-ux-cam provides " \
          "UXCam, and native code can still `import UXCam`), or run pod install with " \
          "UXCAM_IOS_SDK_SOURCE=spm so both share one package#{uxcam_app_pod ? ", and remove pod 'UXCam' from the Podfile" : ''}"
  end
elsif uxcam_app_pod && uxcam_source != 'cocoapods'
  unless uxcam_source_env.empty?
    raise "[RNUxcam] UXCAM_IOS_SDK_SOURCE=#{uxcam_source} adds UXCam, but your Podfile also adds pod 'UXCam'. " \
          "Remove pod 'UXCam' from the Podfile. react-native-ux-cam provides the SDK"
  end
  # Use the app's own pod so only one UXCam is linked, and tell them to move off it.
  uxcam_source = 'cocoapods'
  unless $rnuxcam_pod_warning_shown
    $rnuxcam_pod_warning_shown = true
    Pod::UI.warn "[RNUxcam] Your Podfile adds pod 'UXCam', so react-native-ux-cam is using that pod " \
                 "instead of adding its own copy. UXCam is no longer published to CocoaPods trunk " \
                 "(the last pod is 3.12.0). Remove pod 'UXCam' from the Podfile so react-native-ux-cam " \
                 "can provide newer SDK versions."
  end
end

if uxcam_source == 'spm' && !defined?(spm_dependency)
  raise "[RNUxcam] UXCAM_IOS_SDK_SOURCE=spm needs React Native 0.75 or later (spm_dependency is missing). " \
        "Unset it to use the default binary setup"
end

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
  s.platform     = :ios, "15.0"
  s.source       = { :git => "https://github.com/uxcam/react-native-ux-cam", :tag => "v#{s.version}" }
  s.source_files = "ios/RNUxcam/**/*.{h,m,mm}"
  s.requires_arc = true
  s.static_framework = true unless uxcam_source == 'spm'

  case uxcam_source
  when 'binary'
    # prepare_command runs on every `pod install` for path pods, which is how React Native
    # autolinks this module. It downloads the SDK into ios/ only when the pinned version is
    # missing. The downloaded files are gitignored and left out of the npm package.
    s.preserve_paths      = 'ios/UXCam.xcframework'
    s.vendored_frameworks = 'ios/UXCam.xcframework'
    # The settings below match what the UXCam pod and Swift package link.
    s.libraries           = 'z', 'iconv', 'c++'
    s.frameworks          = 'AVFoundation', 'CoreGraphics', 'CoreMedia', 'CoreVideo', 'CoreTelephony',
                            'MobileCoreServices', 'QuartzCore', 'SystemConfiguration', 'Security', 'WebKit'
    s.user_target_xcconfig = {
      'LIBRARY_SEARCH_PATHS' => '$(inherited) "$(TOOLCHAIN_DIR)/usr/lib/swift/$(PLATFORM_NAME)" "/usr/lib/swift"'
    }
    s.prepare_command = <<-CMD
      set -eu
      VERSION="#{uxcam_version}"
      CHECKSUM="#{uxcam_checksum}"
      STAMP="ios/.uxcam-sdk-version"
      if [ -d "ios/UXCam.xcframework" ] && [ "$(cat "$STAMP" 2>/dev/null)" = "$VERSION $CHECKSUM" ]; then
        exit 0
      fi
      echo "[RNUxcam] Downloading UXCam iOS SDK $VERSION from #{uxcam_spm_url}/releases"
      TMP="$(mktemp -d)"
      trap 'rm -rf "$TMP"' EXIT
      curl -fsSL --retry 3 "#{uxcam_spm_url}/releases/download/$VERSION/UXCam.xcframework.zip" -o "$TMP/UXCam.xcframework.zip"
      ACTUAL="$(shasum -a 256 "$TMP/UXCam.xcframework.zip" | cut -d ' ' -f 1)"
      if [ "$ACTUAL" != "$CHECKSUM" ]; then
        echo "[RNUxcam] Checksum mismatch for UXCam $VERSION: expected $CHECKSUM, got $ACTUAL" >&2
        exit 1
      fi
      unzip -q "$TMP/UXCam.xcframework.zip" "UXCam.xcframework/*" -d "$TMP"
      rm -rf "ios/UXCam.xcframework" "$STAMP"
      mv "$TMP/UXCam.xcframework" "ios/UXCam.xcframework"
      echo "$VERSION $CHECKSUM" > "$STAMP"
    CMD
  when 'spm'
    spm_dependency(s,
      url: uxcam_spm_url,
      requirement: { kind: 'upToNextMinorVersion', minimumVersion: uxcam_version },
      products: ['UXCam']
    )
  when 'cocoapods'
    s.dependency 'UXCam', "~> #{uxcam_version}"
  end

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
