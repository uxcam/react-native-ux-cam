/**
 * Screen tagging test app: React Native New Architecture + React Navigation 7.
 *
 * Covers native stack, JS stack (@react-navigation/stack), bottom tabs, native and JS modals,
 * swapping NavigationContainers (auth -> app) and a nested NavigationIndependentTree.
 * Set APP_KEY to run the hands-free scenario (never commit a key).
 */
import React, {useEffect, useState} from 'react';
import {Alert, Button, Modal, StyleSheet, Text, View} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {
  NavigationContainer,
  NavigationIndependentTree,
  createNavigationContainerRef,
} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {createStackNavigator} from '@react-navigation/stack';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import RNUxcam, {
  Occlusion,
  OcclusionType,
  UXCamScreenOptions,
  useUXCamNavigationTracking,
  useUXCamPopupScreen,
} from 'react-native-ux-cam';

export const APP_KEY = '';
// 'full': stacks, modals, container swap, nested tree. 'extras': tab bar with plain screens, RN <Modal>
// (plain and popup-tagged), transparentModal, formSheet, Alert. 'single': one screen. 'nonav': no
// navigation library at all.
type Mode = 'full' | 'extras' | 'single' | 'nonav';
export const MODE: Mode = 'full';
// false: baseline run without automatic tagging (native SDK class names, manual tags only).
export const TRACKING = true;
const useNavigationTracking: typeof useUXCamNavigationTracking = TRACKING ? useUXCamNavigationTracking : () => {};
const STEP_MS = 5000;

const rootRef = createNavigationContainerRef<any>();
const wizardRef = createNavigationContainerRef<any>();

// ---------------------------------------------------------------- screens

function Screen({title, color, children}: {title: string; color: string; children?: React.ReactNode}) {
  return (
    <View style={[styles.screen, {backgroundColor: color}]}>
      <Text style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

const Login = () => <Screen title="Login" color="#fde68a" />;
const ForgotPassword = () => <Screen title="Forgot password" color="#fcd34d" />;
const Feed = () => <Screen title="Feed (native stack)" color="#bfdbfe" />;
const Article = () => <Screen title="Article (native push)" color="#93c5fd" />;
const ShareSheet = () => <Screen title="Share sheet (native modal, occluded)" color="#c4b5fd" />;
const Paywall = () => <Screen title="Paywall (full-screen modal)" color="#f9a8d4" />;
const Catalog = () => <Screen title="Catalog (JS stack)" color="#bbf7d0" />;
const Filters = () => <Screen title="Filters (JS modal)" color="#86efac" />;
const Step1 = () => <Screen title="Wizard step 1 (independent tree)" color="#fed7aa" />;
const Step2 = () => <Screen title="Wizard step 2 (independent tree, occluded)" color="#fdba74" />;

function Product() {
  // Hybrid: tagged manually once on mount; automatic tracking restores it on revisit.
  useEffect(() => {
    RNUxcam.tagScreenName('Product (manual)');
  }, []);
  return <Screen title="Product (JS push, manual tag)" color="#4ade80" />;
}

// ---------------------------------------------------------------- navigators

const AuthStack = createNativeStackNavigator();
const NativeStack = createNativeStackNavigator();
const JsStack = createStackNavigator();
const WizardStack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

const paywallTagging: UXCamScreenOptions = {uxcamScreenName: 'Paywall'};

function NativeTab() {
  return (
    <NativeStack.Navigator>
      <NativeStack.Screen name="Feed" component={Feed} />
      <NativeStack.Screen name="Article" component={Article} />
      <NativeStack.Screen name="ShareSheet" component={ShareSheet} options={{presentation: 'modal'}} />
      <NativeStack.Screen
        name="PaywallScreen"
        component={Paywall}
        options={{presentation: 'fullScreenModal', ...paywallTagging}}
      />
    </NativeStack.Navigator>
  );
}

function JsTab() {
  return (
    <JsStack.Navigator>
      <JsStack.Group>
        <JsStack.Screen name="Catalog" component={Catalog} />
        <JsStack.Screen name="Product" component={Product} />
      </JsStack.Group>
      <JsStack.Group screenOptions={{presentation: 'modal'}}>
        <JsStack.Screen name="Filters" component={Filters} />
      </JsStack.Group>
    </JsStack.Navigator>
  );
}

function WizardHost() {
  // A second, independent NavigationContainer inside a screen, tracked with its own ref.
  useNavigationTracking(wizardRef);
  return (
    <NavigationIndependentTree>
      <NavigationContainer ref={wizardRef}>
        <WizardStack.Navigator>
          <WizardStack.Screen name="Step1" component={Step1} />
          <WizardStack.Screen name="Step2" component={Step2} />
        </WizardStack.Navigator>
      </NavigationContainer>
    </NavigationIndependentTree>
  );
}

function AppTabs() {
  return (
    <Tabs.Navigator screenOptions={{headerShown: false}}>
      <Tabs.Screen name="NativeTab" component={NativeTab} />
      <Tabs.Screen name="JsTab" component={JsTab} />
      <Tabs.Screen name="WizardTab" component={WizardHost} />
    </Tabs.Navigator>
  );
}

// ---------------------------------------------------------------- scenario

type Step = [label: string, expected: string, run: (setLoggedIn: (v: boolean) => void) => void];
type Scenario = {steps: Step[]; occludedScreens: string[]; ref?: typeof rootRef};

const STEPS: Step[] = [
  ['auth: forgot password (native push)', 'ForgotPassword', () => rootRef.navigate('ForgotPassword')],
  ['auth: back', 'Login', () => rootRef.goBack()],
  ['swap containers: log in', 'Feed', setLoggedIn => setLoggedIn(true)],
  ['native push', 'Article', () => rootRef.navigate('NativeTab', {screen: 'Article'})],
  ['native modal', 'ShareSheet', () => rootRef.navigate('NativeTab', {screen: 'ShareSheet'})],
  ['dismiss native modal', 'Article', () => rootRef.goBack()],
  ['full-screen modal (uxcamScreenName)', 'Paywall', () => rootRef.navigate('NativeTab', {screen: 'PaywallScreen'})],
  ['dismiss full-screen modal', 'Article', () => rootRef.goBack()],
  ['JS stack tab', 'Catalog', () => rootRef.navigate('JsTab', {screen: 'Catalog'})],
  ['JS push (manual tag on mount)', 'Product (manual)', () => rootRef.navigate('JsTab', {screen: 'Product'})],
  ['JS modal', 'Filters', () => rootRef.navigate('JsTab', {screen: 'Filters'})],
  ['dismiss JS modal (manual name restored)', 'Product (manual)', () => rootRef.goBack()],
  ['JS pop', 'Catalog', () => rootRef.goBack()],
  ['independent tree tab', 'Step1', () => rootRef.navigate('WizardTab')],
  ['inner push', 'Step2', () => wizardRef.navigate('Step2')],
  ['inner back', 'Step1', () => wizardRef.goBack()],
  ['back to native tab', 'Article', () => rootRef.navigate('NativeTab')],
  ['independent tree tab again (still mounted)', 'Step1', () => rootRef.navigate('WizardTab')],
];

function runScenario({steps, occludedScreens, ref = rootRef}: Scenario, setLoggedIn: (v: boolean) => void = () => {}) {
  const occlusion: Occlusion = {
    type: OcclusionType.Overlay,
    screens: occludedScreens,
    excludeMentionedScreens: false,
  };
  console.log(`[AutoTest] starting UXCam (mode ${MODE})`);
  RNUxcam.optIntoVideoRecording();
  RNUxcam.startWithConfiguration({
    userAppKey: APP_KEY,
    enableIntegrationLogging: true,
    occlusions: occludedScreens.length ? [occlusion] : [],
  });
  const identity = MODE === 'full' ? 'screen-tagging-new-arch-test' : `screen-tagging-${MODE}`;
  RNUxcam.setUserIdentity(TRACKING ? identity : `${identity}-baseline`);

  const timers = steps.map(([label, expected, run], i) =>
    setTimeout(() => {
      const at = ref.isReady() ? ref.getCurrentRoute()?.name : 'not ready';
      console.log(`[AutoTest] step ${i + 1}: ${label} -> expect "${expected}" (root ref before: ${at})`);
      // Slow emulators can take seconds to mount a new container; wait for it instead of failing.
      const attempt = (left: number) => {
        if (ref.isReady() || left === 0) run(setLoggedIn);
        else timers.push(setTimeout(() => attempt(left - 1), 200));
      };
      attempt(25);
    }, (i + 1) * STEP_MS),
  );
  timers.push(setTimeout(() => console.log('[AutoTest] done'), (steps.length + 1) * STEP_MS));
  return () => timers.forEach(clearTimeout);
}

// ---------------------------------------------------------------- app

function FullApp() {
  const [loggedIn, setLoggedIn] = useState(false);

  // One ref shared by two separate containers (keyed so React remounts them): tracking follows the
  // swap from the auth container to the app container.
  useNavigationTracking(rootRef);
  useEffect(
    () => (APP_KEY ? runScenario({steps: STEPS, occludedScreens: ['ShareSheet', 'Step2']}, setLoggedIn) : undefined),
    [],
  );

  return (
    <GestureHandlerRootView style={styles.flex}>
      {loggedIn ? (
        <NavigationContainer key="app" ref={rootRef}>
          <AppTabs />
        </NavigationContainer>
      ) : (
        <NavigationContainer key="auth" ref={rootRef}>
          <AuthStack.Navigator>
            <AuthStack.Screen name="Login" component={Login} />
            <AuthStack.Screen name="ForgotPassword" component={ForgotPassword} />
          </AuthStack.Navigator>
          {!APP_KEY && <Button title="Log in" onPress={() => setLoggedIn(true)} />}
        </NavigationContainer>
      )}
    </GestureHandlerRootView>
  );
}

// ---------------------------------------------------------------- extras: tabs, popups, sheets

type PopupKind = 'none' | 'plain' | 'tagged';
let setPopupKind: (kind: PopupKind) => void = () => {};

function ProfileTab() {
  const [popup, setPopup] = useState<PopupKind>('none');
  useEffect(() => {
    setPopupKind = setPopup;
  }, []);
  // Option for popups that are not navigation screens: tag them while visible.
  useUXCamPopupScreen('Promo popup', popup === 'tagged');
  return (
    <Screen title="Profile tab (plain screen)" color="#e9d5ff">
      <Modal visible={popup !== 'none'} animationType="slide" onRequestClose={() => setPopup('none')}>
        <Screen
          title={popup === 'tagged' ? 'RN <Modal> tagged as "Promo popup" (occluded)' : 'RN <Modal> without tag'}
          color={popup === 'tagged' ? '#fca5a5' : '#fecaca'}
        />
      </Modal>
    </Screen>
  );
}

const HomeTab = () => <Screen title="Home tab (plain screen)" color="#bfdbfe" />;
const SearchTab = () => <Screen title="Search tab (plain screen)" color="#bbf7d0" />;
const TransparentPopup = () => (
  <View style={styles.transparent}>
    <View style={styles.card}>
      <Text style={styles.title}>Transparent modal route</Text>
    </View>
  </View>
);
const Sheet = () => <Screen title="Form sheet route (occluded)" color="#fde68a" />;

const ExtrasRoot = createNativeStackNavigator();
const PlainTabs = createBottomTabNavigator();

function MainTabs() {
  return (
    <PlainTabs.Navigator>
      <PlainTabs.Screen name="HomeTab" component={HomeTab} />
      <PlainTabs.Screen name="SearchTab" component={SearchTab} />
      <PlainTabs.Screen name="ProfileTab" component={ProfileTab} />
    </PlainTabs.Navigator>
  );
}

const EXTRA_STEPS: Step[] = [
  ['tab (plain screen)', 'SearchTab', () => rootRef.navigate('Main', {screen: 'SearchTab'})],
  ['tab (plain screen)', 'ProfileTab', () => rootRef.navigate('Main', {screen: 'ProfileTab'})],
  ['RN <Modal> without tag', 'ProfileTab', () => setPopupKind('plain')],
  ['close RN <Modal>', 'ProfileTab', () => setPopupKind('none')],
  ['RN <Modal> with useUXCamPopupScreen', 'Promo popup', () => setPopupKind('tagged')],
  ['close tagged RN <Modal>', 'ProfileTab', () => setPopupKind('none')],
  ['transparentModal route', 'TransparentPopup', () => rootRef.navigate('TransparentPopup')],
  ['dismiss transparentModal', 'ProfileTab', () => rootRef.goBack()],
  ['formSheet route', 'Sheet', () => rootRef.navigate('Sheet')],
  ['dismiss formSheet', 'ProfileTab', () => rootRef.goBack()],
  ['tab (plain screen)', 'HomeTab', () => rootRef.navigate('Main', {screen: 'HomeTab'})],
  ['Alert.alert (stays open)', 'HomeTab', () => Alert.alert('Native alert', 'Not a navigation screen')],
];

function ExtrasApp() {
  useNavigationTracking(rootRef);
  useEffect(
    () => (APP_KEY ? runScenario({steps: EXTRA_STEPS, occludedScreens: ['Promo popup', 'Sheet']}) : undefined),
    [],
  );
  return (
    <GestureHandlerRootView style={styles.flex}>
      <NavigationContainer ref={rootRef}>
        <ExtrasRoot.Navigator>
          <ExtrasRoot.Screen name="Main" component={MainTabs} options={{headerShown: false}} />
          <ExtrasRoot.Screen
            name="TransparentPopup"
            component={TransparentPopup}
            options={{presentation: 'transparentModal', headerShown: false}}
          />
          <ExtrasRoot.Screen name="Sheet" component={Sheet} options={{presentation: 'formSheet'}} />
        </ExtrasRoot.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}

// ---------------------------------------------------------------- single screen / no navigation

const SingleStack = createNativeStackNavigator();
const OnlyScreen = () => <Screen title="Only screen (single-screen app)" color="#ccfbf1" />;

function SingleApp() {
  useNavigationTracking(rootRef);
  useEffect(() => (APP_KEY ? runScenario({steps: [], occludedScreens: []}) : undefined), []);
  return (
    <NavigationContainer ref={rootRef}>
      <SingleStack.Navigator>
        <SingleStack.Screen name="OnlyScreen" component={OnlyScreen} />
      </SingleStack.Navigator>
    </NavigationContainer>
  );
}

function NoNavApp() {
  // No navigation library and no tracking: what do customers get by default?
  useEffect(() => (APP_KEY ? runScenario({steps: [], occludedScreens: []}) : undefined), []);
  return <Screen title="Plain React Native app (no navigation library)" color="#f5f5f4" />;
}

export default function App() {
  if (MODE === 'extras') return <ExtrasApp />;
  if (MODE === 'single') return <SingleApp />;
  if (MODE === 'nonav') return <NoNavApp />;
  return <FullApp />;
}

const styles = StyleSheet.create({
  transparent: {flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 32},
  card: {backgroundColor: 'white', borderRadius: 16, padding: 24},
  flex: {flex: 1},
  screen: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  title: {fontSize: 26, fontWeight: '700', textAlign: 'center', color: '#111827'},
});
