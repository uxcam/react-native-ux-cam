# Installs the UXCam iOS SDK for RNUxcam.podspec, in apps that use CocoaPods.
#
# The UXCam iOS SDK is no longer published to CocoaPods trunk: 3.12.0 is the last UXCam pod.
# Every uxcam-ios release (https://github.com/uxcam/uxcam-ios) attaches UXCam.xcframework.zip,
# the file that the uxcam-ios Swift package also downloads. During `pod install` this helper
# downloads that zip, checks it against the release's SHA-256 checksum (the checksum in
# uxcam-ios's Package.swift), keeps it in a cache, and unpacks the XCFramework inside this
# package, where the podspec vendors it.
#
# Environment variables, for builds that cannot reach GitHub:
#   UXCAM_IOS_SDK_ZIP        path to UXCam.xcframework.zip, used instead of downloading it
#   UXCAM_IOS_SDK_URL        URL to download the zip from instead of the GitHub release
#   UXCAM_IOS_SDK_CACHE_DIR  cache directory (default: ~/Library/Caches/react-native-ux-cam)
# The zip must match the checksum whichever way it is obtained.

require 'digest'
require 'fileutils'
require 'tmpdir'

module RNUxcamIosSdk
  class Error < StandardError; end

  RELEASE_URL = 'https://github.com/uxcam/uxcam-ios/releases/download/%s/UXCam.xcframework.zip'.freeze
  ZIP_NAME = 'UXCam.xcframework.zip'.freeze
  # Where the XCFramework is unpacked, relative to the package root (not published to npm).
  FRAMEWORKS_DIR = File.join('ios', 'Frameworks').freeze

  module_function

  # The UXCam iOS SDK release, read from Package.swift so that CocoaPods and Swift Package
  # Manager apps get the same SDK.
  def version(package_root)
    manifest = File.join(package_root, 'Package.swift')
    File.read(manifest)[/^let uxcamVersion: Version = "([^"]+)"/, 1] or
      fail!("could not read uxcamVersion from #{manifest}")
  end

  # Makes sure the XCFramework of `version` is unpacked in the package, downloading it if needed,
  # and returns its path relative to package_root, for s.vendored_frameworks.
  def install_xcframework(version:, sha256:, package_root:)
    relative_path = File.join(FRAMEWORKS_DIR, version, 'UXCam.xcframework')
    framework_path = File.join(package_root, relative_path)
    unless File.exist?(File.join(framework_path, 'Info.plist'))
      extract(zip_path(version, sha256), File.dirname(framework_path))
      remove_other_versions(File.join(package_root, FRAMEWORKS_DIR), version)
    end
    relative_path
  end

  # The UXCam pod from CocoaPods trunk holds the same SDK (3.12.0 and earlier). With both, the app
  # would link two copies of UXCam, so stop with instructions while the Podfile still adds it.
  def check_podfile!
    return unless defined?(Pod::Config)

    podfile = Pod::Config.instance.podfile_path
    return unless podfile && File.file?(podfile)

    File.foreach(podfile).with_index(1) do |line, number|
      next unless line =~ /^\s*pod\s+['"]UXCam['"]/

      fail!("#{podfile}:#{number} adds the UXCam pod (#{line.strip}). react-native-ux-cam " \
            'installs the UXCam iOS SDK itself: remove that line and run pod install again.')
    end
  end

  # The UXCam iOS SDK supports iOS 15.0 and later from 3.13.0. When a Podfile target that uses
  # RNUxcam is set below that, CocoaPods stops with a generic "required a higher minimum
  # deployment target"; say what to change instead.
  def check_deployment_target!(minimum)
    return unless defined?(Pod::Config)

    # React Native's use_native_modules! loads this podspec while the Podfile is still being
    # evaluated; asking for the Podfile then would evaluate it again from inside itself. Only check
    # once CocoaPods has the Podfile, when it loads the podspec again to resolve the pods.
    podfile = Pod::Config.instance.instance_variable_get(:@podfile)
    return unless podfile

    podfile.target_definition_list.each do |definition|
      next unless definition.dependencies.any? { |dependency| dependency.root_name == 'RNUxcam' }

      platform = definition.platform
      next unless platform && platform.name == :ios && platform.deployment_target
      next unless platform.deployment_target < Pod::Version.new(minimum)

      fail!("react-native-ux-cam needs iOS #{minimum} or later (the minimum of the UXCam iOS SDK), " \
            "but the Podfile sets target '#{definition.name}' to iOS #{platform.deployment_target}. " \
            "Set `platform :ios, '#{minimum}'` in ios/Podfile and the app's iOS deployment target " \
            "to #{minimum} or later, then run pod install again.")
    end
  rescue Error
    raise
  rescue StandardError
    # This check only improves an error message; never fail pod install because of it.
    nil
  end

  def zip_path(version, sha256)
    local = ENV['UXCAM_IOS_SDK_ZIP'].to_s
    unless local.empty?
      local = File.expand_path(local)
      fail!("UXCAM_IOS_SDK_ZIP is set to #{local}, which does not exist.") unless File.file?(local)
      verify!(local, sha256, version, source: 'UXCAM_IOS_SDK_ZIP')
      return local
    end

    cached = File.join(cache_dir, version, ZIP_NAME)
    return cached if File.file?(cached) && Digest::SHA256.file(cached).hexdigest == sha256

    download(version, sha256, cached)
    cached
  end

  def download(version, sha256, destination)
    url = ENV['UXCAM_IOS_SDK_URL'].to_s
    url = format(RELEASE_URL, version) if url.empty?
    FileUtils.mkdir_p(File.dirname(destination))
    partial = "#{destination}.#{Process.pid}.download"
    log "[RNUxcam] Downloading the UXCam iOS SDK #{version} from #{url}"
    unless system('curl', '--fail', '--silent', '--show-error', '--location', '--retry', '3',
                  '--output', partial, url)
      FileUtils.rm_f(partial)
      fail!("could not download #{url}. Check the network connection, or download that file " \
            'and set UXCAM_IOS_SDK_ZIP to its path.')
    end
    begin
      verify!(partial, sha256, version, source: url)
    rescue StandardError
      FileUtils.rm_f(partial)
      raise
    end
    File.rename(partial, destination)
  end

  def verify!(zip, sha256, version, source:)
    actual = Digest::SHA256.file(zip).hexdigest
    return if actual == sha256

    fail!("the UXCam iOS SDK #{version} from #{source} does not match its checksum: " \
          "expected #{sha256}, got #{actual}.")
  end

  # Unpacks into a temporary directory next to the destination, then moves the XCFramework into
  # place, so an interrupted pod install never leaves a partial XCFramework behind.
  def extract(zip, destination)
    FileUtils.mkdir_p(destination)
    Dir.mktmpdir('unzip-', destination) do |tmp|
      fail!("could not unzip #{zip}.") unless system('unzip', '-q', zip, '-d', tmp)

      unpacked = File.join(tmp, 'UXCam.xcframework')
      fail!("#{zip} does not contain UXCam.xcframework.") unless File.exist?(File.join(unpacked, 'Info.plist'))

      target = File.join(destination, 'UXCam.xcframework')
      FileUtils.rm_rf(target)
      File.rename(unpacked, target)
    end
  rescue Errno::EACCES, Errno::EROFS => e
    fail!("could not unpack the UXCam iOS SDK into #{destination}: #{e.message}. " \
          'pod install needs to write into the react-native-ux-cam package directory.')
  end

  # Removes XCFrameworks of other SDK versions left by earlier installs.
  def remove_other_versions(frameworks_root, version)
    Dir.children(frameworks_root).each do |entry|
      next if entry == version || entry !~ /\A\d+\.\d+\.\d+/

      FileUtils.rm_rf(File.join(frameworks_root, entry))
    end
  end

  def cache_dir
    dir = ENV['UXCAM_IOS_SDK_CACHE_DIR'].to_s
    dir.empty? ? File.join(Dir.home, 'Library', 'Caches', 'react-native-ux-cam') : File.expand_path(dir)
  end

  def log(message)
    defined?(Pod::UI) ? Pod::UI.puts(message) : puts(message)
  end

  # Raised while CocoaPods evaluates the podspec, which reports it as
  # "[!] Invalid `RNUxcam.podspec` file: <message>." with the podspec line.
  def fail!(message)
    raise Error, "[RNUxcam] #{message.chomp('.')}"
  end
end
