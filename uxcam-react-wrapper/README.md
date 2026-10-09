# react-native-ux-cam

## Installation
`$yarn add file:/path-to-the-uxcam-react-wrapper`

For iOS, you will need to update pod as well:

`cd ios && pod update && cd ..`

>Starting from 5.3.0, we no longer support project with react native version <0.60.0. Use manual linking for older version to add [UXCam](https://github.com/uxcam/ios-sdk/raw/main/UXCam.xcframework.zip) to your project.

>iOS 10 is the lowest version supported for recording sessions, which matches the default minimum version for new React Native projects.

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
import { UXCamScreenOptions } from 'react-native-ux-cam';

const checkout: UXCamScreenOptions = { uxcamScreenName: 'Checkout' }; // explicit name
const hidden: UXCamScreenOptions = { uxcamIgnore: true };              // don't tag automatically

<Stack.Screen name="CheckoutStep1" component={Checkout} options={{ title: 'Checkout', ...checkout }} />
```
In TypeScript, spread the UXCam keys into `options` as above: React Navigation's option types are closed,
so writing `uxcamScreenName` directly in the `options` literal is an excess-property error.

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

Register tracking before calling `startWithConfiguration` (a hook in your root component is enough).
If UXCam is started earlier, or natively instead of from JavaScript, also turn off
`enableAutomaticScreenNameTagging` in that configuration so the native SDK does not tag `MainActivity` /
`RNSScreen` before tracking takes over.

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
