import {NavigationContainerRefWithCurrent} from '@react-navigation/native';
import {Occlusion, OcclusionType} from 'react-native-ux-cam';

import {startUXCam} from './config';
import {store} from '../store/store';
import {start} from '../store/auth/reducer';

// Hands-free scenario for verifying automatic screen tagging on a simulator/emulator.
// Set an app key to enable it; leave empty for normal use (never commit a key).
export const AUTO_TEST_APP_KEY = '';
export const AUTO_TEST_STEP_MS = 5000;

// Screen-scoped occlusion keyed by an automatic name and a manual name: both screens must be fully
// overlaid in the recording, every other screen visible.
export const AUTO_TEST_OCCLUDED_SCREENS = ['ScrollViewScreen', 'Video Player (manual)'];

type Step = [label: string, run: (ref: NavigationContainerRefWithCurrent<any>) => void];

// Expected timeline: Home, Video Player (manual), Home, View Occlusion, Home, UIOptionScreen,
// ScrollViewScreen, Gesture Tag (manual), SectionListScreen, Gesture Tag (manual), APIScreen, SettingsScreen
const STEPS: Step[] = [
  ['VideoScreen (manual tag via useFocusEffect)', ref => ref.navigate('VideoScreen' as never)],
  ['back to Home (auto)', ref => ref.goBack()],
  ['ViewOcclusionScreen (uxcamScreenName option)', ref => ref.navigate('ViewOcclusionScreen' as never)],
  ['back to Home (auto)', ref => ref.goBack()],
  ['UI tab (auto)', ref => ref.navigate('UIStackNavigator' as never)],
  ['ScrollViewScreen (auto)', ref => ref.navigate('UIStackNavigator', {screen: 'ScrollViewScreen'})],
  ['GestureTagScreen (manual tag once on mount)', ref => ref.navigate('UIStackNavigator', {screen: 'GestureTagScreen'})],
  ['SectionListScreen (auto)', ref => ref.navigate('UIStackNavigator', {screen: 'SectionListScreen'})],
  ['back to GestureTagScreen (manual name restored)', ref => ref.goBack()],
  ['API tab (auto)', ref => ref.navigate('APIStackNavigator' as never)],
  ['Settings tab (auto)', ref => ref.navigate('SettingNavigator' as never)],
];

export function runAutoTest(ref: NavigationContainerRefWithCurrent<any>) {
  if (!AUTO_TEST_APP_KEY) {
    return () => {};
  }
  console.log('[AutoTest] starting UXCam');
  store.dispatch(start({appkey: AUTO_TEST_APP_KEY, username: 'screen-tagging-auto-test'}));
  const overlay = {
    type: OcclusionType.Overlay,
    screens: AUTO_TEST_OCCLUDED_SCREENS,
    excludeMentionedScreens: false,
  } as Occlusion;
  startUXCam(
    {
      userAppKey: AUTO_TEST_APP_KEY,
      enableIntegrationLogging: true,
      occlusions: [overlay],
    },
    'screen-tagging-auto-test',
  );

  const timers = STEPS.map(([label, run], index) =>
    setTimeout(() => {
      console.log(`[AutoTest] step ${index + 1}: ${label}`);
      run(ref);
    }, (index + 1) * AUTO_TEST_STEP_MS),
  );
  timers.push(
    setTimeout(
      () => console.log('[AutoTest] done'),
      (STEPS.length + 1) * AUTO_TEST_STEP_MS,
    ),
  );
  return () => timers.forEach(clearTimeout);
}
