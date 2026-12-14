# react-native-ux-cam

## Installation
`$yarn add file:/path-to-the-uxcam-react-wrapper`

On iOS this package supports **Swift Package Manager only**: it needs React Native 0.89 or later in SwiftPM
mode and iOS 15.1+. React Native's SwiftPM autolinking adds the module and the UXCam iOS SDK
([uxcam/uxcam-ios](https://github.com/uxcam/uxcam-ios)); there is no `pod install` step. See the
[iOS SPM guide](SPM_INSTALL_GUIDE.md).

>From 7.0.0 this package needs **React Native 0.89 or later** (iOS and Android), and CocoaPods is not
supported (`pod install` stops with an error).

| Your app | Use |
|---|---|
| React Native 0.89+ with SwiftPM | 7.x |
| React Native 0.89+ still on CocoaPods | Move to SwiftPM, then 7.x (`6.0.27` does not build with React Native 0.89) |
| React Native 0.88 or earlier | `npm install react-native-ux-cam@^6.0.27`, with CocoaPods |

See [Which version to use](SPM_INSTALL_GUIDE.md#which-version-to-use) and
[Moving an existing CocoaPods app to SwiftPM](SPM_INSTALL_GUIDE.md#moving-an-existing-cocoapods-app-to-swiftpm).

### Android

The Android SDK (`com.uxcam:uxcam`) is published to Maven Central and to UXCam's own Maven repository. Gradle normally resolves it from
Maven Central, but if your build fails with `Could not find com.uxcam:uxcam:<version>` (for example when a release has not reached
Maven Central yet, or your Gradle setup restricts repositories) add UXCam's repository to your app:

**Bare React Native** — `android/build.gradle`:

```groovy
allprojects {
    repositories {
        // ...
        maven { url 'https://sdk.uxcam.com/android/' }
    }
}
```

**Expo** — `app.json` / `app.config.js`, then run `npx expo prebuild`:

```json
[
  "expo-build-properties",
  {
    "android": {
      "extraMavenRepos": ["https://sdk.uxcam.com/android/"]
    }
  }
]
```

## Usage
```javascript
import RNUxcam from 'react-native-ux-cam';
RNUxcam.optIntoVideoRecording(); // Add this line to enable screen recordings
 const configuration = {
    userAppKey: 'YOUR API KEY',
    /*
        disable advanced gestures if you're having issues with
        swipe gestures and touches during app interaction
    */
    // enableAdvancedGestureRecognition: false
 }
RNUxcam.startWithConfiguration(configuration);
```

## Automatic screen tagging

React Native renders every screen inside the same native container, so the native SDKs can only see
generic names (`RNSScreen`, `MainActivity`). Register your navigation library once and UXCam tags each
screen with its route name.

| Navigation | Status |
|---|---|
| React Navigation 7 — native stack, JS stack, tabs, nested navigators, modal routes, nested `NavigationIndependentTree`s, containers swapped on one ref | Supported |
| React Navigation 6 | Beta |
| Expo Router | Beta |
| react-native-navigation (Wix) | Beta |
| No navigation library | Not covered — tag screens with `RNUxcam.tagScreenName(...)` |

**React Navigation**
```tsx
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { useUXCamNavigationTracking } from 'react-native-ux-cam';

export default function App() {
  const navigationRef = useNavigationContainerRef();
  useUXCamNavigationTracking(navigationRef);
  return <NavigationContainer ref={navigationRef}>{/* … */}</NavigationContainer>;
}
```

**Expo Router (beta)** (in the root `app/_layout.tsx`)
```tsx
import { useNavigationContainerRef } from 'expo-router';
import { useUXCamNavigationTracking } from 'react-native-ux-cam';

useUXCamNavigationTracking(useNavigationContainerRef(), { nameFormat: 'expo-router' });
```
Screens are named by route pattern (`/`, `/settings`, `/product/[id]`), never by real parameter values.

**react-native-navigation (Wix, beta)**, once at startup
```js
import { Navigation } from 'react-native-navigation';
import RNUxcam from 'react-native-ux-cam';

RNUxcam.startReactNativeNavigationTracking(Navigation);
```

**Manual tags always win.** Screens that call `RNUxcam.tagScreenName(...)` keep their manual name,
including when the user navigates back to them, so you can mix automatic and manual tagging freely.

A manual tag made while the screen mounts (in an effect or `useFocusEffect`) replaces the route name
before it is recorded. A manual tag made later (after `InteractionManager.runAfterInteractions`, a
fetch or a timer) arrives after the route name, so the first visit records both. From then on, UXCam
remembers that the route tags itself: a new visit waits up to 1 second for the manual tag, and uses the
route name only if none arrives. During that wait the previous screen's name stays. To record a single
name from the very first visit, set `uxcamScreenName` on the screen, or `uxcamIgnore: true` if the screen
always tags itself.

**Modals and popups** follow the native SDK rule: a modal with a name shows that name, a modal without
one keeps the screen underneath. Modal routes (`presentation: 'modal' | 'fullScreenModal' |
'transparentModal' | 'formSheet'`) are named by their route. React Native `<Modal>`, alerts, action
sheets and bottom sheets keep the screen underneath unless you name them:
```tsx
import { useUXCamPopupScreen } from 'react-native-ux-cam';

useUXCamPopupScreen('Promo popup', visible); // restores the screen underneath when it closes
```
Outside components: `const close = RNUxcam.tagPopupScreen('Promo popup'); … close();`

Per-screen control through screen options (React Navigation) or `passProps` (Wix):
```tsx
import type { UXCamScreenOptions } from 'react-native-ux-cam';

const checkout: UXCamScreenOptions = { uxcamScreenName: 'Checkout' }; // explicit name
const hidden: UXCamScreenOptions = { uxcamIgnore: true };              // don't tag automatically

<Stack.Screen name="CheckoutStep1" component={Checkout} options={{ title: 'Checkout', ...checkout }} />
```
In TypeScript, spread the UXCam keys into `options` as above: React Navigation's option types are closed,
so writing `uxcamScreenName` directly in the `options` literal is an excess-property error.

The name follows option changes, so you can name a screen once its data has loaded. Until then the
screen is recorded under its route name:
```tsx
const name: UXCamScreenOptions = { uxcamScreenName: `Product: ${product.name}` };
navigation.setOptions(name);
```

Options (second argument):

| Option | Default | Description |
|---|---|---|
| `nameFormat` | `'route-name'` | `'expo-router'` for route-pattern names |
| `screenNameResolver(route)` | — | return a name to rename, `null` to skip, `undefined` for the default |
| `disableNativeAutoTagging` | `true` | turn off native class-name tagging when tracking starts (overrides `enableAutomaticScreenNameTagging`; not turned back on when tracking stops) |

Options are read when tracking starts. `useUXCamNavigationTracking` restarts tracking only when the ref changes.

**Nested `NavigationIndependentTree`s**: call `useUXCamNavigationTracking` in the component that renders each
container. The hook knows which tree is nested in which. `startNavigationTracking` always counts as the
outermost tree, so use the hook for nested trees; if every tree uses `startNavigationTracking`, start the
outer tracker first. Two independent trees that are mounted at the same time without being nested (for example an
overlay container next to the app container) are treated as nested and can hide each other's screens.

**Start order.** Tracking turns native class-name tagging off through the start configuration only if it
is registered before `startWithConfiguration` runs. Otherwise it turns it off right after, and the native
SDK may already have tagged `MainActivity` / `RNSScreen` once. React runs a component's effects in the
order they are written, and child effects before parent effects, so call the hook before the effect that
starts UXCam:
```tsx
export default function App() {
  const navigationRef = useNavigationContainerRef();
  useUXCamNavigationTracking(navigationRef);                         // 1. registers tracking
  useEffect(() => { RNUxcam.startWithConfiguration(config); }, []); // 2. starts UXCam
  return <NavigationContainer ref={navigationRef}>{/* … */}</NavigationContainer>;
}
```
If you start UXCam earlier (for example in `index.js`), or natively instead of from JavaScript, set
`enableAutomaticScreenNameTagging: false` in that configuration yourself.

# For testing example app
## Setup
`yarn install`

`yarn add react-native-ux-cam`
### or if adding locally
`yarn add file:/path-to-uxcam-plugin`

## Add the key from UXCam to App.js file

## Running
`react-native run-android`

`react-native run-ios`


## History
This is an updated way of integrating the UXCam SDK react-native following on from the original work by Mark Miyashita (https://github.com/negativetwelve) without whom this would have all been much harder!
