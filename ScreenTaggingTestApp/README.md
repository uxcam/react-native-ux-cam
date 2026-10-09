# ScreenTaggingTestApp

Device test app for automatic screen tagging in `react-native-ux-cam` (React Native 0.87.1, New
Architecture only, React Navigation 7.5). Each mode is a hands-free scenario that navigates on a timer and
logs the screen name it expects at every step.

| Mode (`MODE` in `App.tsx`) | Covers | Expected timeline |
|---|---|---|
| `full` | auth container replaced by app container on one ref, native stack push/pop, native `modal`, `fullScreenModal` with `uxcamScreenName`, JS stack (`@react-navigation/stack`) push/pop, JS modal, manual tag restored on revisit, nested `NavigationIndependentTree` (incl. revisit while mounted) | Login, ForgotPassword, Login, Feed, Article, ShareSheet, Article, Paywall, Article, Catalog, Product (manual), Filters, Product (manual), Catalog, Step1, Step2, Step1, Article, Step1 |
| `extras` | bottom tabs with plain screens, RN `<Modal>` without and with `useUXCamPopupScreen`, `transparentModal`, `formSheet`, `Alert` | HomeTab, SearchTab, ProfileTab, Promo popup, ProfileTab, TransparentPopup, ProfileTab, Sheet, ProfileTab, HomeTab |
| `single` | one navigator with one screen | OnlyScreen |
| `nonav` | no navigation library, no tracking (baseline) | `unknown` (iOS) / `MainActivity` (Android) |

`TRACKING = false` (or `TRACKING=false scripts/run-scenario.sh …`) runs the same scenario without automatic
tagging, as a baseline: native SDK class names plus the app's manual and popup tags (user identity suffix
`-baseline`).

Occluded screens (overlay, `screens` rule): `ShareSheet`, `Step2` (full); `Promo popup`, `Sheet` (extras).

## Setup

```sh
cd ScreenTaggingTestApp
SKIP_YARN_COREPACK_CHECK=1 yarn install     # wrapper is a file: dependency -> node_modules copy
bundle install && (cd ios && bundle exec pod install)
npx react-native start                        # Metro
```

The wrapper is **copied** into `node_modules/react-native-ux-cam` at install time. After editing
`../uxcam-react-wrapper/src`, sync it before running:

```sh
rsync -a ../uxcam-react-wrapper/src/ node_modules/react-native-ux-cam/src/
```

Native wrapper changes need a reinstall (`yarn install --force`) and a rebuild.

### iOS (Xcode 26+)

```sh
cd ios && xcodebuild -workspace ScreenTaggingTestApp.xcworkspace -scheme ScreenTaggingTestApp \
  -configuration Debug -sdk iphonesimulator -destination 'id=<UDID>' -derivedDataPath build
xcrun simctl install <UDID> build/Build/Products/Debug-iphonesimulator/ScreenTaggingTestApp.app
```

### Android

Needs Android SDK build-tools 37.0.0 and platform 37 (`sdkmanager "build-tools;37.0.0" "platforms;android-37.0"`).

```sh
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk && adb reverse tcp:8081 tcp:8081
```

## Running a scenario

```sh
UXCAM_APP_KEY=<test app key> IOS_UDID=<UDID> scripts/run-scenario.sh full /tmp/screen-tagging-runs
```

The key is written into `App.tsx` only for the run and removed afterwards — never commit it. The script
backgrounds the apps (it does not kill them) so the sessions upload with video.

## Verifying

Judge results from the **recorded** UXCam timeline, not from the JS logs: the native SDKs can re-apply
names on their own. Open the test app's sessions in the UXCam dashboard, filter by user identity and check
each session's screen list against the expected screens logged by the app (`[AutoTest] step N: … -> expect …`).

User identities: `screen-tagging-new-arch-test` (full), `screen-tagging-extras`, `screen-tagging-single`,
`screen-tagging-nonav`. Screenshots are taken ~2.5 s after each step (`NN.png`).
