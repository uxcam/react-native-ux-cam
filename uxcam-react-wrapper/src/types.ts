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
    Blur = 3
}

export interface Occlusion {
    readonly type: OcclusionType;
    /** Screen names this occlusion applies to (all screens when omitted). */
    screens?: string[];
    /** When true, applies to every screen except `screens`. */
    excludeMentionedScreens?: boolean;
}