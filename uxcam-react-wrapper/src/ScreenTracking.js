// Automatic screen tagging driven by the app's navigation library.
//
// The native SDKs name screens after native view controllers / activities, which in React Native are
// generic containers (RNSScreen, MainActivity). This module listens to the navigation library instead
// and tags the focused route's name. Manual `tagScreenName` calls always win over automatic tags.
//
// Kept free of React Native imports so it can be unit tested with plain Node.

const DEFAULT_SETTLE_DELAY_MS = 300;
const WIX_SETTLE_DELAY_MS = 50;

// How far before a navigation event a manual tag that could not be attributed to a route key still
// counts as belonging to the new screen.
// React Navigation: the screen's own effects run just before the container emits `state`/`ready`.
// Wix: the screen mounts at the start of the push animation, `componentDidAppear` fires at its end.
const REACT_NAVIGATION_MANUAL_LOOKBACK_MS = 100;
const WIX_MANUAL_LOOKBACK_MS = 1000;

const GROUP_SEGMENT = /^\(.*\)$/;

/**
 * Builds an Expo Router screen name from the focused route chain. Expo Router names every screen
 * relative to its parent layout ("(tabs)", "index", "product/[id]"), so the names are joined from the
 * root, layout groups are dropped and a trailing "index" collapses into its parent:
 * (tabs) › index → "/", (tabs) › settings › index → "/settings", product/[id] → "/product/[id]".
 */
export function expoRouterScreenName(rootState) {
    const segments = [];
    let state = rootState;
    while (state && Array.isArray(state.routes) && state.routes.length > 0) {
        const focused = state.routes[state.index != null ? state.index : state.routes.length - 1];
        if (!focused) break;
        String(focused.name).split('/').forEach(segment => {
            if (segment && !GROUP_SEGMENT.test(segment)) segments.push(segment);
        });
        state = focused.state;
    }
    if (segments[segments.length - 1] === 'index') segments.pop();
    return '/' + segments.join('/');
}

function nonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function createScreenTracking({
    bridge,
    now = () => Date.now(),
    setTimeout: schedule = (fn, ms) => setTimeout(fn, ms),
    clearTimeout: cancel = (id) => clearTimeout(id),
    log = (...args) => console.warn('[UXCam]', ...args),
}) {
    let lastManualTag = null; // { name, time }
    let lastTaggedName = null;
    let activeTrackers = 0;
    let disableNativeAutoTagging = false;
    let started = false;
    const committers = new Set();

    function safely(fn) {
        return (...args) => {
            try {
                return fn(...args);
            } catch (error) {
                log('Automatic screen tagging error:', error && error.message ? error.message : error);
                return undefined;
            }
        };
    }

    function recordManualTag(name) {
        lastManualTag = { name, time: now() };
        lastTaggedName = name;
        committers.forEach(committer => committer.onManualTag(name));
    }

    function tag(name) {
        if (name === lastTaggedName) return;
        lastTaggedName = name;
        bridge.tagScreenName(name);
    }

    function prepareStartConfiguration(configuration) {
        started = true;
        if (!disableNativeAutoTagging || !configuration) return configuration;
        return { ...configuration, enableAutomaticScreenNameTagging: false };
    }

    function activate(options) {
        activeTrackers += 1;
        if (options.disableNativeAutoTagging !== false) {
            disableNativeAutoTagging = true;
            // Before start the native setter is a no-op (Android logs an exception); the start
            // configuration carries the flag instead.
            if (started) safely(() => bridge.setAutomaticScreenNameTagging(false))();
        }
    }

    // Shared settle/commit logic for every navigation library. `onNavigation(key, resolveName)` is
    // called for each focus change; the tag is decided `settleDelayMs` later so that the transition
    // finishes and the screen's own manual tag, if any, lands first.
    //
    // Manual tags are attributed to a screen key: the focused route at the time of the call when
    // `getCurrentKey` can tell (React Navigation), otherwise by time — a manual tag inside the
    // navigation's window belongs to the new screen (Wix, or before the container is ready).
    function createCommitter({ settleDelayMs, manualLookbackMs, getCurrentKey }) {
        let pendingTimer = null;
        let lastSettledAt = -Infinity;
        // A manual tag made just before tracking started (e.g. by the initial screen) still counts.
        let unkeyedManual = lastManualTag;
        const manualNameByKey = new Map();

        const commit = safely((key, resolveName, navigationTime) => {
            pendingTimer = null;
            const windowStart = Math.max(lastSettledAt, navigationTime - manualLookbackMs);
            lastSettledAt = now();

            if (unkeyedManual && unkeyedManual.time >= windowStart) {
                manualNameByKey.set(key, unkeyedManual.name);
            }
            unkeyedManual = null;

            if (manualNameByKey.has(key)) {
                // Usually already sent by the app; tag() skips it then. On revisit it restores the name.
                tag(manualNameByKey.get(key));
                return;
            }
            const name = nonEmptyString(resolveName());
            if (name) tag(name);
        });

        const committer = {
            onManualTag(name) {
                const key = getCurrentKey ? safely(getCurrentKey)() : null;
                if (key != null) {
                    manualNameByKey.set(key, name);
                } else {
                    unkeyedManual = { name, time: now() };
                }
            },
            onNavigation(key, resolveName) {
                const navigationTime = now();
                if (pendingTimer != null) cancel(pendingTimer);
                pendingTimer = schedule(() => commit(key, resolveName, navigationTime), settleDelayMs);
            },
            stop() {
                if (pendingTimer != null) cancel(pendingTimer);
                pendingTimer = null;
                committers.delete(committer);
            },
        };
        committers.add(committer);
        return committer;
    }

    function resolveWith(options, route, explicitName, ignored) {
        if (ignored) return null;
        const explicit = nonEmptyString(explicitName);
        if (explicit) return explicit;
        if (typeof options.screenNameResolver === 'function') {
            const resolved = options.screenNameResolver(route);
            if (resolved !== undefined) return resolved;
        }
        return route.name;
    }

    /**
     * React Navigation / Expo Router. `navigationRef` is the NavigationContainer ref
     * (`useNavigationContainerRef()` / `createNavigationContainerRef()`). Returns a stop function.
     */
    function startNavigationTracking(navigationRef, options = {}) {
        if (!navigationRef || typeof navigationRef.addListener !== 'function') {
            log('startNavigationTracking: expected a NavigationContainer ref');
            return () => {};
        }

        const committer = createCommitter({
            settleDelayMs: options.settleDelayMs != null ? options.settleDelayMs : DEFAULT_SETTLE_DELAY_MS,
            manualLookbackMs: REACT_NAVIGATION_MANUAL_LOOKBACK_MS,
            getCurrentKey: () => {
                if (typeof navigationRef.isReady === 'function' && !navigationRef.isReady()) return null;
                const route = navigationRef.getCurrentRoute();
                return route ? route.key : null;
            },
        });
        let currentKey = null;
        let stopped = false;

        const resolveName = (route) => {
            const screenOptions = typeof navigationRef.getCurrentOptions === 'function'
                ? navigationRef.getCurrentOptions() || {}
                : {};
            const current = navigationRef.getCurrentRoute();
            // The focused route can change between scheduling and committing.
            if (!current || current.key !== route.key) return null;
            const routeForResolver = options.nameFormat === 'expo-router'
                ? { ...current, name: expoRouterScreenName(navigationRef.getRootState()) }
                : current;
            return resolveWith(options, routeForResolver, screenOptions.uxcamScreenName, screenOptions.uxcamIgnore === true);
        };

        const handleFocusChange = safely(() => {
            if (stopped) return;
            if (typeof navigationRef.isReady === 'function' && !navigationRef.isReady()) return;
            const route = navigationRef.getCurrentRoute();
            if (!route || route.key === currentKey) return;
            currentKey = route.key;
            committer.onNavigation(route.key, () => resolveName(route));
        });

        activate(options);
        const unsubscribers = [
            navigationRef.addListener('ready', handleFocusChange),
            navigationRef.addListener('state', handleFocusChange),
        ];
        handleFocusChange();

        return () => {
            if (stopped) return;
            stopped = true;
            committer.stop();
            unsubscribers.forEach(unsubscribe => safely(() => typeof unsubscribe === 'function' && unsubscribe())());
            activeTrackers -= 1;
            if (activeTrackers === 0) disableNativeAutoTagging = false;
        };
    }

    /**
     * Wix react-native-navigation. Pass the `Navigation` object. Returns a stop function.
     */
    function startReactNativeNavigationTracking(Navigation, options = {}) {
        if (!Navigation || typeof Navigation.events !== 'function') {
            log('startReactNativeNavigationTracking: expected the react-native-navigation Navigation object');
            return () => {};
        }

        const committer = createCommitter({
            settleDelayMs: options.settleDelayMs != null ? options.settleDelayMs : WIX_SETTLE_DELAY_MS,
            manualLookbackMs: WIX_MANUAL_LOOKBACK_MS,
        });
        let stopped = false;

        activate(options);
        const subscription = Navigation.events().registerComponentDidAppearListener(safely((event) => {
            if (stopped || !event) return;
            if (event.componentType && event.componentType !== 'Component') return;
            const passProps = event.passProps || {};
            const route = { name: event.componentName, key: event.componentId, params: passProps };
            committer.onNavigation(event.componentId, () =>
                resolveWith(options, route, passProps.uxcamScreenName, passProps.uxcamIgnore === true));
        }));

        return () => {
            if (stopped) return;
            stopped = true;
            committer.stop();
            safely(() => subscription && subscription.remove && subscription.remove())();
            activeTrackers -= 1;
            if (activeTrackers === 0) disableNativeAutoTagging = false;
        };
    }

    return {
        recordManualTag,
        prepareStartConfiguration,
        startNavigationTracking,
        startReactNativeNavigationTracking,
    };
}
