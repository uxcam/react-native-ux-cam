#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

#ifdef RCT_NEW_ARCH_ENABLED

// The generated spec header is <RNUxcamSpec/RNUxcamSpec.h> with SwiftPM and recent CocoaPods
// setups, and "RNUxcamSpec.h" with older React Native versions.
#if __has_include(<RNUxcamSpec/RNUxcamSpec.h>)
#import <RNUxcamSpec/RNUxcamSpec.h>
#else
#import "RNUxcamSpec.h"
#endif
@interface RNUxcam: RCTEventEmitter <NativeRNUxcamSpec>

#else

#import <React/RCTBridgeModule.h>
@interface RNUxcam: RCTEventEmitter <RCTBridgeModule>

#endif

@end