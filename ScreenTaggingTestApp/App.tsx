/**
 * Screen tagging test app: React Native New Architecture + React Navigation 7.
 *
 * Covers native stack, JS stack (@react-navigation/stack), bottom tabs, native and JS modals,
 * swapping NavigationContainers (auth -> app) and a nested NavigationIndependentTree.
 * Set APP_KEY to run the hands-free scenario (never commit a key).
 */
import React, {useEffect, useState} from 'react';
import {Button, StyleSheet, Text, View} from 'react-native';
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
} from 'react-native-ux-cam';

export const APP_KEY = '';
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
  useUXCamNavigationTracking(wizardRef);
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

function runScenario(setLoggedIn: (v: boolean) => void) {
  const occlusion: Occlusion = {
    type: OcclusionType.Overlay,
    screens: ['ShareSheet', 'Step2'],
    excludeMentionedScreens: false,
  };
  console.log('[AutoTest] starting UXCam');
  RNUxcam.optIntoVideoRecording();
  RNUxcam.startWithConfiguration({userAppKey: APP_KEY, enableIntegrationLogging: true, occlusions: [occlusion]});
  RNUxcam.setUserIdentity('screen-tagging-new-arch-test');

  const timers = STEPS.map(([label, expected, run], i) =>
    setTimeout(() => {
      const at = rootRef.isReady() ? rootRef.getCurrentRoute()?.name : 'not ready';
      console.log(`[AutoTest] step ${i + 1}: ${label} -> expect "${expected}" (root ref before: ${at})`);
      run(setLoggedIn);
    }, (i + 1) * STEP_MS),
  );
  timers.push(setTimeout(() => console.log('[AutoTest] done'), (STEPS.length + 1) * STEP_MS));
  return () => timers.forEach(clearTimeout);
}

// ---------------------------------------------------------------- app

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false);

  // One ref shared by two separate containers (keyed so React remounts them): tracking follows the
  // swap from the auth container to the app container.
  useUXCamNavigationTracking(rootRef);
  useEffect(() => (APP_KEY ? runScenario(setLoggedIn) : undefined), []);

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

const styles = StyleSheet.create({
  flex: {flex: 1},
  screen: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  title: {fontSize: 26, fontWeight: '700', textAlign: 'center', color: '#111827'},
});
