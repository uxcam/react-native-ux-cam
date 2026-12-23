export interface Configuration {
    userAppKey: string;
    enableIntegrationLogging?: boolean;
    enableMultiSessionRecord?: boolean;
    enableCrashHandling?: boolean;
    enableAutomaticScreenNameTagging?: boolean;
    enableAdvancedGestureRecognition?: boolean;
    enableNetworkLogging?: boolean;
    enableImprovedWebViewCapture?: boolean;
    occlusions?: Occlusion[];
}

export enum OcclusionType {
    OccludeAllTextFields = 1,
    Overlay = 2,
    Blur = 3,
    /** Finds text on the screen with on-device text recognition and hides it. See {@link AITextOcclusion}. */
    AITextOcclusion = 5
}

export interface Occlusion {
    readonly type: OcclusionType;
    /** Screen names this occlusion applies to (all screens when omitted). */
    screens?: string[];
    /** When true, applies to every screen except `screens`. */
    excludeMentionedScreens?: boolean;
}

/**
 * Hides the text found on the screen by on-device text recognition.
 *
 * Android: the app must add `com.uxcam:uxcam-ai-text-occlusion`, at the same version as the UXCam
 * Android SDK. Without it no text is hidden.
 */
export interface AITextOcclusion extends Occlusion {
    readonly type: OcclusionType.AITextOcclusion;
    /**
     * iOS only: languages to recognize, as Vision language codes. Default `['en-US']`.
     * Android always recognizes Latin and Devanagari text.
     */
    recognitionLanguages?: string[];
    /** Do not record gestures on the occluded screens. When omitted, the native SDK default applies: `true` on Android, `false` on iOS. */
    hideGestures?: boolean;
}
